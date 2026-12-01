from pathlib import Path
import json,base64,hashlib,re
p=Path(__file__).resolve().parent
# Recreate generated output directories and fail explicitly if an authored asset is missing.
(p/'dist/server').mkdir(parents=True, exist_ok=True)
(p/'dist/client').mkdir(parents=True, exist_ok=True)
html=(p/'src/index.html').read_text()
# Shared modules are emitted later; derive their hash from the actual source now.
shared={'shared.js':'src/shared.js','planning.js':'src/planning.js','integrated-shared.js':'src/integrated-shared.js','roster-shared.js':'src/roster-shared.js','payroll-v3.js':'src/payroll-v3.js'}
def version_url(m):
    name=m.group(1);f=p/shared[name] if name in shared else p/'dist/client'/name
    if not f.is_file():
        raise FileNotFoundError(f'Missing deployment asset: {f.relative_to(p)}')
    return '/'+name+'?v='+hashlib.sha256(f.read_bytes()).hexdigest()[:12]
html=re.sub(r'/([a-zA-Z0-9_-]+\.(?:js|css))(?=")',version_url,html)
ops_html=(p/'src/operations.html').read_text()
ops_html=re.sub(r'/([a-zA-Z0-9_-]+\.(?:js|css))(?=")',version_url,ops_html)
pre='const HTML='+json.dumps(html)+';\nconst OPS_HTML='+json.dumps(ops_html)+';\n'
code=(p/'src/server.mjs').read_text()
(p/'dist/server/index.js').write_text(pre+(p/'src/shared.js').read_text()+(p/'src/planning.js').read_text()+(p/'src/integrated-shared.js').read_text()+(p/'src/roster-shared.js').read_text()+(p/'src/payroll-v3.js').read_text()+(p/'src/roster-server.js').read_text()+(p/'src/november.js').read_text()+(p/'src/integrated-server.js').read_text()+(p/'src/operations-server.js').read_text()+(p/'src/planning-server.js').read_text()+(p/'src/enhanced-server.js').read_text()+code)
(p/'dist/client/shared.js').write_text((p/'src/shared.js').read_text())

(p/'dist/client/planning.js').write_text((p/'src/planning.js').read_text())

(p/'dist/client/integrated-shared.js').write_text((p/'src/integrated-shared.js').read_text())

(p/'dist/client/roster-shared.js').write_text((p/'src/roster-shared.js').read_text())

(p/'dist/client/payroll-v3.js').write_text((p/'src/payroll-v3.js').read_text())

# Generate the standalone recovery client from authored source before the Worker bundler.
transfer=(p/'src/attachment-transfer.mjs').read_text()
def part(start,end):
    return transfer.split(start,1)[1].split(end,1)[0].strip()
codec='function makeArchiveCodec()'+part('function makeArchiveCodec()','export {makeArchiveCodec};')
exporter='function exportInOriginal(codec,expectedOrigin)'+part('function exportInOriginal(codec,expectedOrigin)','function initImport(')
importer='function initImport(codec,originalOrigin)'+part('function initImport(codec,originalOrigin)','// Manual recovery is a fallback')
direct='function initDirect(codec,originalOrigin)'+part('function initDirect(codec,originalOrigin)','function escapeHtml(')
origin=re.search(r"const ORIGINAL_ORIGIN='([^']+)';",transfer).group(1)
client='const exportInOriginalSource='+json.dumps(exporter)+';const makeArchiveCodecSource='+json.dumps('('+codec+')')+';\n'
client+='try{('+direct+')(('+codec+')(),'+json.dumps(origin)+');}catch(e){console.warn("Recover direct: browser enhancement unavailable");}\n'
client+='try{('+importer+')(('+codec+')(),'+json.dumps(origin)+');}catch(e){console.warn("Recover archive: browser enhancement unavailable");}\n'
(p/'dist/client/attachment-recovery-ui.js').write_text(client)
