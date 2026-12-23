"""After npm run build, inline the local bundle for a self-contained browser preview."""

from base64 import b64encode
from pathlib import Path
import json, re

here = Path(__file__).resolve().parent
dist = here / "dist"
scripts = list((dist / "assets").glob("*.js"))
assert len(scripts) == 1
models = {
    p.stem: "data:model/gltf-binary;base64," + b64encode(p.read_bytes()).decode()
    for p in (dist / "models").glob("*.glb")
}
script = (
    "window.studyData="
    + (here.parent / "notebooks" / "studies" / "study.json").read_text(encoding="utf-8")
    + ";window.pairData="
    + (here.parent / "notebooks" / "studies" / "matched.json").read_text(encoding="utf-8")
    + ";window.moldFiles="
    + json.dumps(models)
    + ";\n"
    + scripts[0].read_text(encoding="utf-8")
)
style = next((dist / "assets").glob("*.css")).read_text(encoding="utf-8")
html = (dist / "index.html").read_text(encoding="utf-8")
html = re.sub(
    '<script type="module".*?</script>',
    lambda _: (
        '<script type="module">'
        + script.replace("</script", "<\\/script")
        + "</script>"
    ),
    html,
)
html = re.sub(
    '<link rel="stylesheet".*?>', lambda _: "<style>" + style + "</style>", html
)
(here / "MoldCell.html").write_text(html, encoding="utf-8")
