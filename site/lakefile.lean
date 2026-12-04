import Lake
open Lake DSL

require verso from git "https://github.com/leanprover/verso.git" @ "v4.35.0"

package «nng-site» where

-- Browser code embedded with `include_str`; listed so that changes trigger a rebuild.
input_file gameJs where
  path := "NNGSite/game.js"

input_file gameCss where
  path := "NNGSite/game.css"

input_file leanContext where
  path := "NNGSite/context.lean"

input_file translations where
  path := "../nng4/.i18n/de/Game.json"

lean_lib NNGSite where
  roots := #[`NNGSite]
  needs := #[gameJs, gameCss, leanContext, translations]

@[default_target]
lean_exe «nng-site» where
  root := `NNGSiteMain
