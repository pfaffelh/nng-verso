import VersoManual
import NNGSite

open Verso.Genre Manual
open Verso.Output Html

-- The icon of the browser tab: ℕ, drawn with lines (an SVG, inline as a data URL), in the colours of the
-- probability game's die
def favicon : String :=
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3QgeD0iNCIgeT0iNCIgd2lkdGg9IjU2IiBoZWlnaHQ9IjU2IiByeD0iMTIiIGZpbGw9IiNmZGZhZjMiIHN0cm9rZT0iIzJiM2E1NSIgc3Ryb2tlLXdpZHRoPSI0Ii8+PGcgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMmIzYTU1IiBzdHJva2Utd2lkdGg9IjQuNSIgc3Ryb2tlLWxpbmVjYXA9InNxdWFyZSIgc3Ryb2tlLWxpbmVqb2luPSJtaXRlciI+PHBhdGggZD0iTTE5IDQ5IFYxNSBMNDUgNDkgVjE1Ii8+PHBhdGggZD0iTTI2IDI1IFY0OSIvPjwvZz48L3N2Zz4="

def config : RenderConfig where
  emitTeX := false
  emitHtmlSingle := .no
  emitHtmlMulti := .immediately
  -- One page per world and per level.
  htmlDepth := 2
  extraHead := #[.tag "link" #[("rel", "icon"), ("type", "image/svg+xml"), ("href", favicon)] .empty]

def main := manualMain (%doc NNGSite) (config := config)
