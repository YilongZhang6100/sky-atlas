"""Publish the standalone Sky Atlas checkout to the signed-in user's GitHub Pages."""
import json
from pathlib import Path
import shutil
import subprocess

root = Path(__file__).resolve().parent


def output(*args):
    return subprocess.check_output(args, cwd=root, text=True).strip()


def run(*args, **kwargs):
    return subprocess.run(args, cwd=root, text=True, check=True, **kwargs)


def publish():
    if not (root / '.git').is_dir() or not (root / 'index.html').is_file():
        raise SystemExit('Run this from the extracted sky-atlas repository, including its hidden .git folder.')
    if not all(shutil.which(tool) for tool in ('git', 'gh')):
        raise SystemExit('Install Git and GitHub CLI, then run gh auth login.')
    if Path(output('git', 'rev-parse', '--show-toplevel')).resolve() != root:
        raise SystemExit('Expected the atlas to be the root of this checkout.')
    if output('git', 'branch', '--show-current') != 'main' or output('git', 'status', '--porcelain'):
        raise SystemExit('Switch to main and commit any changes before publishing.')
    api = ['gh', 'api', '--hostname', 'github.com']
    login = output(*api, 'user', '--jq', '.login')
    name = f'{login}/sky-atlas'
    url = f'https://github.com/{name}'
    if 'origin' not in output('git', 'remote').splitlines():
        print(f'Creating public repository {url}', flush=True)
        run(*api, 'user/repos', '--method', 'POST', '--silent', '--input', '-',
            input=json.dumps({'name': 'sky-atlas', 'private': False,
                              'description': 'Sky Atlas · 星空图'}))
        run('git', 'remote', 'add', 'origin', url + '.git')
    if output('git', 'remote', 'get-url', '--push', '--all', 'origin') != url + '.git':
        raise SystemExit(f'Expected origin to point to {url}.git. Check the signed-in account.')
    run('git', '-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential',
        'push', '-u', 'origin', 'main')
    repo = f'repos/{name}'
    if not json.loads(output(*api, repo, '--jq', '.has_pages')):
        run(*api, repo + '/pages', '--method', 'POST', '--input', '-', '--silent',
            input=json.dumps({'source': {'branch': 'main', 'path': '/'}}))
    pages = json.loads(output(*api, repo + '/pages'))
    source = pages.get('source') or {}
    if source.get('branch') != 'main' or source.get('path') != '/':
        raise SystemExit(f'Check the Pages branch and folder at {url}/settings/pages')
    print(f'Repository  {url}')
    print('Pages URL   ' + pages['html_url'] + ' (the initial build may take a few minutes)')


if __name__ == '__main__':
    try:
        publish()
    except subprocess.CalledProcessError as exc:
        raise SystemExit('Publishing stopped. See the Git or GitHub CLI error above.') from exc
