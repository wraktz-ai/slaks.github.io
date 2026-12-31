"""Prints what Apple's crash reports in a folder say: which process, why, and where it stood."""
import json, pathlib, sys

for f in sorted(pathlib.Path(sys.argv[1]).glob('*.ips')):
    head, _, body = f.read_text(errors='replace').partition('\n')
    try:
        h, b = json.loads(head), json.loads(body)
    except ValueError:
        print(f.name, 'cannot be read'); continue
    print(f"== {f.name}: {b.get('procName', h.get('app_name'))} at {b.get('captureTime')}")
    for k in ('exception', 'termination', 'asi', 'ktriageinfo', 'vmSummary'):
        if b.get(k): print(f'  {k}: {str(b[k])[:900]}')
    images = b.get('usedImages', []); t = b.get('faultingThread', 0); threads = b.get('threads', [])
    if t < len(threads):
        print('  thread', t, threads[t].get('name') or threads[t].get('queue'))
        for fr in threads[t].get('frames', [])[:28]:
            i = fr.get('imageIndex', -1); print('   ', (images[i].get('name') if 0 <= i < len(images) else '?'), fr.get('symbol', hex(fr.get('imageOffset', 0))), fr.get('symbolLocation', ''))
