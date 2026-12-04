/-! The context of the levels, which the bridge elaborates (once) after `import Game`: the tactic
`game_hovers` (the goals with what hovering over their parts shows, as in the probability game) and
the namespace of the game. -/

/-! The goals with what hovering over their parts shows (for the game's goal display: the bridge,
`server/bridge.py`, asks for them after a proof with the tactic `game_hovers`). As in the Lean Game
Server (`GameServer/CheckProof/Hovers.lean`) and VS Code's infoview: each part of a goal with its
type, its form with the implicit arguments, and the docstring of its constant. -/

namespace NNGHovers
open Lean Elab Tactic Meta Widget

/-- Constants written with notation (`+`, `=`, a numeral, …): for them the popup has no explicit form. -/
def notations : List Name :=
  [``HAdd.hAdd, ``HSub.hSub, ``HMul.hMul, ``HDiv.hDiv, ``HPow.hPow, ``Neg.neg, ``Inv.inv, ``OfNat.ofNat,
   ``Eq, ``Ne, ``LE.le, ``LT.lt, ``GE.ge, ``GT.gt, ``Iff, ``And, ``Or, ``Not, ``Membership.mem]

/-- What hovering over a part shows: its type, its form with the implicit arguments, the first
paragraph of the docstring of its constant, and the constant. -/
def popup (ti : TermInfo) : MetaM (Option Json) :=
  withLCtx ti.lctx {} do
    try
      let e ← instantiateMVars ti.expr
      let ty ← try pure (some (toString (← ppExpr (← inferType e)))) catch _ => pure none
      let c := e.getAppFn.constName?
      -- (the explicit form with `_` for instances; not for numbers and the operations with notation,
      -- whose explicit form only lists the types: `@HAdd.hAdd ℝ ℝ ℝ _ a b`)
      let plain := c.any fun n => notations.contains n || e.isRawNatLit
      let ex ← if plain then pure none else
        some <$> toString <$> withOptions (fun o => (pp.explicit.set o true).setBool `pp.instances false) (ppExpr e)
      let doc ← match c with
        | some n => pure ((← findDocString? (← getEnv) n).map fun d => (d.splitOn "\n\n").head!)
        | none => pure none
      return some (Json.mkObj [("type", toJson ty), ("expr", toJson ex), ("doc", toJson doc),
        ("name", toJson (c.map toString))])
    catch _ => return none

/-- The text of `c` as JSON (`{text}`, `{append}`, `{tag: [i, …]}`), each tag an index into the hovers. -/
partial def encode (c : CodeWithInfos) : StateT (Array Json × Std.HashMap String Nat) MetaM Json := do
  match c with
  | .text t => return Json.mkObj [("text", t)]
  | .append cs => return Json.mkObj [("append", Json.arr (← cs.mapM encode))]
  | .tag i sub =>
    let inner ← encode sub
    let some (ti : TermInfo) := (match i.info.val.info with
      | .ofTermInfo ti => some ti | .ofDelabTermInfo d => some d.toTermInfo | _ => none) | return inner
    let hover ← liftM (popup ti)
    let some h := hover | return inner
    let key := h.compress
    let (hs, keys) ← get
    let idx ← match keys[key]? with
      | some k => pure k
      | none => do set (hs.push h, keys.insert key hs.size); pure hs.size
    return Json.mkObj [("tag", Json.arr #[toJson idx, inner])]

/-- The name of a hypothesis as the goal shows it (`x✝` for an inaccessible one). -/
def shown (n : Name) : String :=
  if n.hasMacroScopes then toString n.eraseMacroScopes ++ "✝" else toString n

/-- For each goal: its case, its hypotheses (names of the same type together, as Lean prints a goal)
and its target; and the hovers. As JSON in an info message. -/
elab "game_hovers" : tactic => do
  let mut goals : Array Json := #[]
  let mut st : Array Json × Std.HashMap String Nat := (#[], {})
  for g in ← getGoals do
    let (j, st') ← g.withContext do
      let mut hyps : Array (Array String × Expr × Option Expr) := #[]
      for d in ← getLCtx do
        if d.isImplementationDetail then continue
        let ty ← instantiateMVars d.type
        let v ← d.value?.mapM instantiateMVars
        match hyps.back? with
        | some (ns, t, none) =>
          if v.isNone && t == ty then hyps := hyps.pop.push (ns.push (shown d.userName), t, none)
          else hyps := hyps.push (#[shown d.userName], ty, v)
        | _ => hyps := hyps.push (#[shown d.userName], ty, v)
      let run : StateT (Array Json × Std.HashMap String Nat) MetaM Json := do
        let mut hs : Array Json := #[]
        for (ns, t, v) in hyps do
          let tj ← encode (← liftM (ppExprTagged t))
          let vj ← v.mapM fun v => do encode (← liftM (ppExprTagged v))
          hs := hs.push (Json.mkObj [("names", toJson ns), ("type", tj), ("value", toJson vj)])
        let target ← encode (← liftM (ppExprTagged (← instantiateMVars (← g.getType))))
        let case := (← g.getTag).eraseMacroScopes
        return Json.mkObj [("case", toJson (if case.isAnonymous then none else some (toString case))),
          ("hyps", Json.arr hs), ("type", target)]
      run.run st
    goals := goals.push j
    st := st'
  logInfo m!"{(Json.mkObj [("goals", Json.arr goals), ("hovers", Json.arr st.1)]).compress}"

end NNGHovers

/-! The hints of a level for the goals now, as lean4game's server finds them
(`GameServer/CheckProof/FindHints.lean` of hhu-adam/GameServer, taken over: the module is not
imported by `Game`): a hint of the level (`Hint` in its proof) whose goal matches a goal of the
player up to the names of the hypotheses and variables. The tactic `game_hints "World" n` writes
them, as JSON, in an info message: for each goal, its hints (`text` with the player's names,
`rawText` with the placeholders `«{x}»`, the translations' key, `varNames`, `hidden`). -/

namespace NNGHints
open Lean Meta Elab Tactic Std GameServer

structure FVarBijection where
  forward : HashMap FVarId FVarId
  backward : HashMap FVarId FVarId

instance : EmptyCollection FVarBijection := ⟨{},{}⟩

def FVarBijection.insert (bij : FVarBijection) (a b : FVarId) : FVarBijection :=
  ⟨bij.forward.insert a b, bij.backward.insert b a⟩

def FVarBijection.insert? (bij : FVarBijection) (a b : FVarId) : Option FVarBijection :=
  let a' := bij.forward.get? a
  let b' := bij.forward.get? b
  if (a' == none || a' == some b) && (b' == none || b' == some a)
  then some $ bij.insert a b
  else none

partial def matchExpr (pattern : Expr) (e : Expr) (bij : FVarBijection := {}) : Option FVarBijection :=
  match pattern, e with
  | .bvar i1, .bvar i2 => if i1 == i2 then bij else none
  | .fvar i1, .fvar i2 => bij.insert? i1 i2
  | .mvar _, .mvar _ => bij
  | .sort _u1, .sort _u2 => bij
  | .const n1 _ls1, .const n2 _ls2 => if n1 == n2 then bij else none
  | .app f1 a1, .app f2 a2 =>
    some bij |> (Option.bind · (fun bij => matchExpr f1 f2 bij)) |> (Option.bind · (fun bij => matchExpr a1 a2 bij))
  | .lam _ t1 b1 _, .lam _ t2 b2 _ =>
    some bij |> (Option.bind · (fun bij => matchExpr t1 t2 bij)) |> (Option.bind · (fun bij => matchExpr b1 b2 bij))
  | .forallE _ t1 b1 _, .forallE _ t2 b2 _ =>
    some bij |> (Option.bind · (fun bij => matchExpr t1 t2 bij)) |> (Option.bind · (fun bij => matchExpr b1 b2 bij))
  | .letE _ t1 v1 b1 _, .letE _ t2 v2 b2 _ =>
    some bij |> (Option.bind · (fun bij => matchExpr t1 t2 bij)) |> (Option.bind · (fun bij => matchExpr v1 v2 bij))
      |> (Option.bind · (fun bij => matchExpr b1 b2 bij))
  | .lit l1, .lit l2 => if l1 == l2 then bij else none
  | .proj i1 n1 e1, .proj i2 n2 e2 => if i1 == i2 && n1 == n2 then matchExpr e1 e2 bij else none
  | .mdata _ pattern', _ => matchExpr pattern' e bij
  | _, .mdata _ e' => matchExpr pattern e' bij
  | _, _ => none

def matchDecls (patterns : Array Expr) (fvars : Array Expr) (strict := true) (initBij : FVarBijection := {}) : MetaM (Option FVarBijection) := do
  let mut bij := initBij
  for i in [:patterns.size] do
    let pattern := patterns[patterns.size - i - 1]!
    if bij.forward.contains pattern.fvarId! then continue
    for j in [:fvars.size] do
      let fvar := fvars[fvars.size - j - 1]!
      if bij.backward.contains fvar.fvarId! then continue
      if let some bij' := matchExpr (← instantiateMVars $ ← inferType pattern) (← instantiateMVars $ ← inferType fvar) bij then
        bij := bij'.insert pattern.fvarId! fvar.fvarId!
        break
    if ! bij.forward.contains pattern.fvarId! then return none
  if !strict || fvars.all (fun fvar => bij.backward.contains fvar.fvarId!) then return some bij
  else return none

def findHints (goal : MVarId) (level : GameLevel) : MetaM (Array Json) := do
  goal.withContext do
    level.hints.filterMapM fun hint => do
      openAbstractCtxResult hint.goal fun hintFVars hintGoal => do
        let some fvarBij := matchExpr (← instantiateMVars hintGoal) (← instantiateMVars $ ← inferType $ mkMVar goal)
          | return none
        let lctx := (← goal.getDecl).lctx
        let some bij ← matchDecls hintFVars lctx.getFVars (strict := hint.strict) (initBij := fvarBij)
          | return none
        let userFVars := hintFVars.map fun v => bij.forward.getD v.fvarId! v.fvarId!
        let text := (← evalHintMessage hint.text) (userFVars.map Expr.fvar)
        let ctx := {env := ← getEnv, mctx := ← getMCtx, lctx := lctx, opts := {}}
        let text ← (MessageData.withContext ctx text).toString
        let mut varNames : Array (String × String) := #[]
        for (fvar₁, fvar₂) in bij.forward.toArray do
          varNames := varNames.push (toString (← fvar₁.getUserName), toString (lctx.get! fvar₂).userName)
        return some (Json.mkObj [("text", text), ("hidden", hint.hidden), ("rawText", hint.rawText),
          ("varNames", toJson varNames)])

/-- The hints of level `n` of world `w` for each goal now. -/
elab "game_hints " w:str n:num : tactic => do
  let games := (gameExt.getState (← getEnv)).toArray
  let mut out : Array Json := #[]
  for (gid, _) in games do
    let some level ← getLevel? {game := gid, world := w.getString.toName, level := n.getNat} | continue
    for g in ← getGoals do
      out := out.push (Json.arr (← findHints g level))
    break
  logInfo m!"{(Json.arr out).compress}"

end NNGHints

namespace MyNat
