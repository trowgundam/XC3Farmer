"""Set the source base href before publishing, so offline hashes stay valid."""
import argparse
from pathlib import Path
import re


def base_href(path):
    path = path.strip('/')
    if path and not re.fullmatch(r'[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*', path):
        raise ValueError('Expected a URL path, such as /XC3Farmer, without a host or query.')
    if any(part in ('.', '..') for part in path.split('/')):
        raise ValueError('Relative path segments are not supported.')
    return f'/{path}/' if path else '/'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base_path', help='Pages base_path output, or an empty string for a root site.')
    args = parser.parse_args()
    index = Path(__file__).resolve().parents[1] / 'XC3Farmer/wwwroot/index.html'
    href = base_href(args.base_path)
    source, count = re.subn(r'<base href="[^"]*"\s*/>', f'<base href="{href}" />', index.read_text())
    if count != 1:
        raise SystemExit('Expected exactly one base element in index.html.')
    index.write_text(source)
    print(f'Pages base href: {href}')
