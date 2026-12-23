"""Exercise the smart course controls and offline mission round trips."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from reach import Reach

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix='morph-courses-') as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    page = Reach(browser.new_page(offline=True, viewport={'width': 1366, 'height': 850}))
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))

    def ready():
        page.wait_for_function("typeof planner !== 'undefined' && !planner.busy && (atlasPage ? !!r : !!run)")
        assert not errors, errors

    def select(control, value):
        page.select_option('#' + control, value)
        ready()

    def click(selector):
        page.click(selector)
        ready()

    for atlas in [True, False]:
        name = 'Robot Atlas' if atlas else 'Morph Lab'
        page.goto((root / (name + '.html')).as_uri())
        ready()
        if atlas:
            select('model', 'switchback')
        else:
            select('profile', 'cargo')
        click('[data-course=tide]')
        assert 'No locked route' in page.inner_text('#courseResult')
        click('#crossings button:last-child')
        assert 'Slat load 0' not in page.inner_text('#sensor')
        click('#swapBody')
        assert page.inner_text('#status') == 'Incomplete'
        click('#swapBody')
        select('scenario', 'relay')
        if atlas:
            select('seed', '2')
        else:
            assert page.input_value('#profile') == 'cargo'
            select('physics', 'cruise')
        for index in range(1, 4):
            click(f'#crossings button:nth-child({index})')
            assert page.inner_text('#sensor') == f'Lock {index} · Matched'
        with page.expect_download() as dl:
            page.click('#export' if atlas else '#save')
        dest = Path(tmp) / (name + '.json')
        dl.value.save_as(dest)
        click('[data-course=freight]')
        assert page.is_visible('#lockedKey')
        click('#crossings button')
        assert 'Span' in page.inner_text('#sensor')
        click('#swapBody')
        assert not page.is_visible('#lockedKey')
        assert page.inner_text('#status') == 'Route found'
        page.set_input_files('#file', dest)
        page.wait_for_function("document.getElementById('scenario').value === 'relay'")
        ready()
        assert page.locator('#crossings button').count() == 3
        click('#crossings button:nth-child(2)')
        assert 'Matched' in page.inner_text('#sensor')
        if atlas:
            for key in page.evaluate('Object.keys(F.names)'):
                select('model', key)
                assert page.inner_text('#status') == 'Route found', key
                click('#crossings button:nth-child(2)')
                assert 'Matched' in page.inner_text('#sensor'), key
    assert not errors, errors
    browser.close()
    print('Smart course crossings, lock comparisons, cruise and mission round trips passed.')
