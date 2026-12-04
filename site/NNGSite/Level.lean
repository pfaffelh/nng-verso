import VersoManual
import NNGSite.I18n

/-!
# Playable levels of the Natural Number Game in Verso, played against the Lean REPL

The directive `:::level "World" n` embeds level `n` of world `World` of nng4. At build time it reads
the level data that `MakeGame` wrote to `.lake/gamedata` of the game and writes a level as the
probability game does (`pg-level`): its texts in English and German (the German ones from nng4's
translations), the statement, the inventory (tactics and theorems with what they say) and the rules
of the level (the tactics allowed, the theorems still locked). In the browser, `game.js` makes a
stage of a world page (one level at a time, the texts as tips) and plays the proof line by line
against the Lean REPL (the bridge of the probability game, `/start` and `/check`).
-/

open Lean Elab
open Verso Doc Elab ArgParse
open Verso.Genre Manual
open Verso.Output (Html)

namespace NNGSite

/-- Where `MakeGame` stored the game data, relative to the site project. -/
def gameDataDir : System.FilePath := ".." / "nng4" / ".lake" / "gamedata"

def gameJs : String := include_str "game.js"
def gameCss : String := include_str "game.css"
/-- What Lean elaborates before a statement (`namespace MyNat`, and the goals with hovers). -/
def leanContext : String := include_str "context.lean"
/-- The German translations of nng4, for the hints, which Lean gives in English (`game.js`). -/
def hintCatalogue : String := include_str "../../nng4/.i18n/de/Game.json"

-- Text in one language (`pg-lang-en`, `pg-lang-de`; `game.js` shows the one chosen).
block_extension Block.lang (lang : String) where
  data := Json.str lang
  traverse _ _ _ := pure none
  extraJs := {JS.mk gameJs}
  extraCss := {CSS.mk gameCss}
  toHtml := some fun _ goB _ data content => do
    let lang := data.getStr?.toOption.getD "en"
    pure <| .tag "div" #[("class", s!"pg-lang pg-lang-{lang}"), ("lang", lang)] (← content.mapM goB)
  toTeX := none

/-- `:::en` … `:::` and `:::de` … `:::`: text in one language. -/
@[directive] def en : DirectiveExpanderOf Unit
  | (), contents => do ``(Verso.Doc.Block.other (Block.lang "en") #[$(← contents.mapM elabBlock),*])
@[directive] def de : DirectiveExpanderOf Unit
  | (), contents => do ``(Verso.Doc.Block.other (Block.lang "de") #[$(← contents.mapM elabBlock),*])

-- Which Lean checks the proofs, in both languages: read when rendering, as `NNG_SERVER` (see
-- `Block.nngLevel`): without it the REPL behind the bridge, with it a leangame server.
block_extension Block.backend where
  data := Json.null
  traverse _ _ _ := pure none
  extraJs := {JS.mk gameJs}
  extraCss := {CSS.mk gameCss}
  toHtml := some fun _ _ _ _ _ => do
    let server := (← IO.getEnv "NNG_SERVER").getD ""
    let (en, de) := if server.isEmpty then
        ("The proofs are checked by the Lean REPL on this server, one line at a time.",
         "Die Beweise prüft die Lean-REPL auf diesem Server, Zeile für Zeile.")
      else
        ("The proofs are checked by the Lean Game Server of the HHU Düsseldorf (leangame), through a proxy on this server.",
         "Die Beweise prüft der Lean-Game-Server der HHU Düsseldorf (leangame), über einen Proxy auf diesem Server.")
    pure <| .seq #[
      .tag "div" #[("class", "pg-lang pg-lang-en"), ("lang", "en")] (.tag "p" #[] (.text true en)),
      .tag "div" #[("class", "pg-lang pg-lang-de"), ("lang", "de")] (.tag "p" #[] (.text true de))]
  toTeX := none

/-- `:::backend` `:::`: which Lean checks the proofs (`Block.backend`). -/
@[directive] def backend : DirectiveExpanderOf Unit
  | (), _ => ``(Verso.Doc.Block.other Block.backend #[])

-- A part of a level's texts: `intro` (the tip of the level), `concl` (after it is solved).
block_extension Block.part (kind lang : String) where
  data := Json.mkObj [("kind", kind), ("lang", lang)]
  traverse _ _ _ := pure none
  toHtml := some fun _ goB _ data content => do
    let kind := (data.getObjValAs? String "kind").toOption.getD ""
    let lang := (data.getObjValAs? String "lang").toOption.getD "en"
    pure <| .tag "div" #[("class", s!"pg-{kind} pg-lang pg-lang-{lang}"), ("lang", lang)] (← content.mapM goB)
  toTeX := none

-- A level: its texts, and in its attributes what `game.js` needs to play it (and the translations
-- of the hints, `nng-i18n.json`).
block_extension Block.nngLevel (world : String) (level : Nat) (attrs : String) where
  data := Json.mkObj [("world", world), ("level", level), ("attrs", attrs)]
  traverse _ _ _ := pure none
  extraJs := {JS.mk gameJs}
  extraCss := {CSS.mk gameCss}
  extraDataFiles := {{ filename := "nng-i18n.json", contents := hintCatalogue.toUTF8 }}
  toHtml := some fun _ goB _ data content => do
    let world := (data.getObjValAs? String "world").toOption.getD ""
    let level := (data.getObjValAs? Nat "level").toOption.getD 0
    let attrs := match (data.getObjValAs? String "attrs").toOption.bind (Json.parse · |>.toOption) with
      | some (.obj kvs) => kvs.toArray.map fun (k, v) => (s!"data-{k}", v.getStr?.toOption.getD v.compress)
      | _ => #[]
    -- Lean: the Lean REPL behind the bridge (`lean/` beside the site), or, built with `NNG_SERVER`
    -- (and `NNG_GAME`), a leangame server: e.g. `NNG_SERVER=https://lean.mathematik.uni-freiburg.de/hhu
    -- NNG_GAME=leanprover-community/nng4 lake exe nng-site` (the Lean Game Server of the HHU, through
    -- the proxy of the probability game's server)
    let server := (← IO.getEnv "NNG_SERVER").map (fun url => #[("data-server", url)]) |>.getD #[]
    let server := server ++ ((← IO.getEnv "NNG_GAME").map (fun g => #[("data-game", g)]) |>.getD #[])
    pure <| .tag "div" (#[("class", "pg-level pg-leanonly"), ("data-world", world),
        ("data-level", toString level), ("data-context", leanContext)] ++ attrs ++ server)
      (.tag "div" #[("class", "pg-text")] (← content.mapM goB))
  toTeX := none

-- The introduction of a world, with the map of the worlds (`data-map`) and their titles.
block_extension Block.nngWorld (world : String) (map : String) where
  data := Json.mkObj [("world", world), ("map", map)]
  traverse _ _ _ := pure none
  extraJs := {JS.mk gameJs}
  extraCss := {CSS.mk gameCss}
  toHtml := some fun _ goB _ data content => do
    let map := (data.getObjValAs? String "map").toOption.getD "[]"
    pure <| .tag "div" #[("class", "nng-world"), ("data-world", (data.getObjValAs? String "world").toOption.getD ""),
      ("data-map", map)] (← content.mapM goB)
  toTeX := none

structure LevelConfig where
  world : String
  level : Nat

instance : FromArgs LevelConfig DocElabM where
  fromArgs := LevelConfig.mk <$> .positional `world .string <*> .positional `level .nat

/-- Reads a JSON file from the game data. -/
def readGameData (file : String) : DocElabM Json := do
  let path := gameDataDir / file
  unless ← path.pathExists do
    throwError "Game data file {path} not found. Did you run `lake build` in the game?"
  match Json.parse (← IO.FS.readFile path) with
  | .ok j => pure j
  | .error e => throwError "Cannot parse {path}: {e}"

/-- Converts a Markdown text of the game, in a language, to Verso blocks. -/
def markdownBlocks (md : String) (lang : String := "en") : DocElabM (Array Term) := do
  if md.all Char.isWhitespace then return #[]
  let md := translate (← loadTranslationsFor lang) md
  let some doc := MD4Lean.parse md (MD4Lean.MD_DIALECT_GITHUB ||| MD4Lean.MD_FLAG_LATEXMATHSPANS)
    | throwError "Cannot parse Markdown:\n{md}"
  doc.blocks.mapM (Markdown.blockFromMarkdown · (handleHeaders := Markdown.strongEmphHeaders))

/-- A text of the game in English and German, as two parts of kind `kind`. -/
def bothLanguages (kind md : String) : DocElabM (Array Term) := do
  let mut out := #[]
  for lang in ["en", "de"] do
    let blocks ← markdownBlocks md lang
    unless blocks.isEmpty do
      out := out.push (← ``(Verso.Doc.Block.other (Block.part $(quote kind) $(quote lang)) #[$blocks,*]))
  return out

/-- An inventory entry of the level data. -/
structure Item where
  name : String
  displayName : String
  locked : Bool
  new : Bool
  hidden : Bool
  disabled : Bool
  /-- For theorems: the statement without the name, e.g. ` (a b : ℕ) : a + b = b + a`. -/
  altTitle : String := ""
deriving FromJson

def available (items : Array Item) : Array Item :=
  items.filter fun i => !i.locked && !i.hidden && !i.disabled

/-- The first paragraph of a documentation text that is no heading: what the tip and the
inventory show of it. -/
def summary (md : String) : String :=
  let paras := (md.splitOn "\n\n").map (·.trimAscii.copy) |>.filter fun p => !p.isEmpty && !p.startsWith "#"
  (paras.headD "").replace "\n" " "

/-- An item for `game.js`: its name, kind, statement, what it says in English and German, and what
a tap puts into the input (`insert`, with `$+` where the cursor goes). -/
def itemJson (kind : String) (i : Item) : DocElabM Json := do
  let file := s!"doc__{kind}__{i.name}.json"
  let doc ← if ← (gameDataDir / file).pathExists then readGameData file else pure (Json.mkObj [])
  let content := (doc.getObjValAs? String "content").toOption.getD ""
  let de := translate (← loadTranslationsFor "de") content
  return Json.mkObj [("name", i.displayName), ("full", i.name), ("kind", kind),
    ("sig", i.altTitle.trimAscii.copy), ("new", i.new), ("en", summary content), ("de", summary de),
    ("insert", (doc.getObjValAs? String "insert").toOption.getD "")]

/--
Embeds a playable level of the game.

```
:::level "Addition" 3
:::
```
-/
@[directive]
def level : DirectiveExpanderOf LevelConfig
  | cfg, _ => do
    let data ← readGameData s!"level__{cfg.world}__{cfg.level}.json"
    let str (key : String) := (data.getObjValAs? String key).toOption.getD ""
    let items (key : String) := (data.getObjValAs? (Array Item) key).toOption.getD #[]
    -- (the theorems: `lemmas` in the game data of older versions of lean4game, `theorems` now)
    let theorems := items "lemmas" ++ items "theorems"
    let intro ← bothLanguages "intro" (str "introduction")
    let concl ← bothLanguages "concl" (str "conclusion")
    let mut inv := #[]
    for i in available (items "tactics") do inv := inv.push (← itemJson "tactic" i)
    for i in available theorems do inv := inv.push (← itemJson "theorem" i)
    let usable (i : Item) := !i.locked && !i.disabled
    let allowed := ((items "tactics").filter usable).map (·.name)
    -- (by the short and the full name)
    let locked := (theorems.filter (!usable ·)).flatMap fun i => #[i.displayName, i.name]
    -- the statement as lean4game shows it, without `:= by`
    let statement := ":=".intercalate ((str "descrFormat").splitOn ":=").dropLast |>.trimAsciiEnd.copy
    let deCat ← loadTranslationsFor "de"
    let attrs := Json.mkObj [("statement", statement), ("title", str "title"),
      ("title-de", translate deCat (str "title")),
      ("allowed", ",".intercalate allowed.toList), ("locked", ",".intercalate locked.toList),
      ("items", (Json.arr inv).compress)]
    ``(Verso.Doc.Block.other (Block.nngLevel $(quote cfg.world) $(quote cfg.level) $(quote attrs.compress)) #[$(intro ++ concl),*])


/-! The worlds of the game, for the map of the worlds in the table of contents. -/

structure MapWorld where
  world : String
  title : String
  titleDe : String := ""
  size : Nat
  preds : Array String
  x : Float := 0
  y : Float := 0
deriving ToJson, FromJson, Inhabited

def layerDistance : Float := 250
def worldDistance : Float := 250

/--
Layered layout: a world's layer is the length of the longest dependency path leading to it.
Within a layer, worlds are ordered by the mean position of their predecessors.
-/
def layoutWorlds (worlds : Array MapWorld) : Array MapWorld := Id.run do
  let mut layer : Std.HashMap String Nat := {}
  for _ in worlds do
    for w in worlds do
      let l := w.preds.foldl (fun acc p => max acc ((layer.getD p 0) + 1)) 0
      layer := layer.insert w.world l
  let depth := worlds.foldl (fun acc w => max acc (layer.getD w.world 0)) 0
  let mut xs : Std.HashMap String Float := {}
  let mut result := #[]
  for l in [0:depth + 1] do
    let inLayer := worlds.filter (layer.getD ·.world 0 == l)
    let key (w : MapWorld) : Float :=
      if w.preds.isEmpty then 0
      else w.preds.foldl (fun acc p => acc + xs.getD p 0) 0 / w.preds.size.toFloat
    let sorted := inLayer.insertionSort fun a b => key a < key b
    let k := sorted.size.toFloat
    for h : i in [0:sorted.size] do
      let w := sorted[i]
      let x := (i.toFloat - (k - 1) / 2) * worldDistance
      xs := xs.insert w.world x
      result := result.push { w with x, y := l.toFloat * layerDistance }
  return result

/-- The worlds of the game with their dependencies, laid out in layers. -/
def gameWorlds : DocElabM (Array MapWorld) := do
  let game ← readGameData "game.json"
  let some (.obj nodes) := (game.getObjVal? "worlds" >>= (·.getObjVal? "nodes")).toOption
    | throwError "No worlds in game data"
  let edges : Array (Array String) :=
    (game.getObjVal? "worlds" >>= (·.getObjValAs? (Array (Array String)) "edges")).toOption.getD #[]
  let catalogue ← loadTranslationsFor "de"
  let worlds := nodes.toArray.map fun (name, node) =>
    let title := (node.getObjValAs? String "title").toOption.getD name
    { world := name
      title
      titleDe := translate catalogue title
      size := (game.getObjVal? "worldSize" >>= (·.getObjValAs? Nat name)).toOption.getD 0
      preds := edges.filterMap fun e => if e[1]? == some name then e[0]? else none
      : MapWorld }
  return layoutWorlds worlds

structure WorldConfig where
  world : String

instance : FromArgs WorldConfig DocElabM where
  fromArgs := WorldConfig.mk <$> .positional `world .string

/-- The introduction of a world, from the game data (the tip at its first level). -/
@[directive]
def worldIntro : DirectiveExpanderOf WorldConfig
  | cfg, _ => do
    let game ← readGameData "game.json"
    let some intro := (game.getObjVal? "worlds" >>= (·.getObjVal? "nodes")
        >>= (·.getObjVal? cfg.world) >>= (·.getObjValAs? String "introduction")).toOption
      | throwError "World {cfg.world} not found in game data"
    let blocks ← bothLanguages "world-intro" intro
    let map := (toJson (← gameWorlds)).compress
    ``(Verso.Doc.Block.other (Block.nngWorld $(quote cfg.world) $(quote map)) #[$blocks,*])

/-- The worlds' data on the front page (`game.js` draws the map in the table of contents). -/
@[directive]
def worldMap : DirectiveExpanderOf Unit
  | (), _ => do
    let map := (toJson (← gameWorlds)).compress
    ``(Verso.Doc.Block.other (Block.nngWorld "" $(quote map)) #[])

end NNGSite
