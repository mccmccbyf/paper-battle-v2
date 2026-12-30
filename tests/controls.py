"""Optional Chromium input regression. Run with a local game URL and Python Playwright."""
import shutil
import sys

from playwright.sync_api import sync_playwright


def center(page, selector):
    rect = page.locator(selector).first.bounding_box()
    assert rect, selector
    return rect['x'] + rect['width'] / 2, rect['y'] + rect['height'] / 2


def check(browser, url, touch):
    viewport = dict(width=390, height=844) if touch else dict(width=1176, height=692)
    page = browser.new_page(viewport=viewport, is_mobile=touch, has_touch=touch)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.clock.install(time=1700000000)
    page.clock.pause_at(1700000001)
    page.goto(url)
    page.evaluate('document.fonts.ready')
    page.clock.fast_forward(60)
    session = page.context.new_cdp_session(page)

    def press(selector):
        click = page.touchscreen.tap if touch else page.mouse.click
        click(*center(page, selector))

    def finger(phase, pos=None):
        points = [dict(x=pos[0], y=pos[1], id=1)] if pos else []
        session.send('Input.dispatchTouchEvent', dict(type='touch' + phase, touchPoints=points))

    def drag(origin, destination, interrupt=False):
        start, end = center(page, origin), center(page, destination)
        if touch:
            finger('Start', start)
            for step in range(1, 6):
                finger('Move', [(x*(5-step)+y*step)/5 for x, y in zip(start, end)])
            finger('Cancel' if interrupt else 'End')
        else:
            page.mouse.move(*start)
            page.mouse.down()
            page.mouse.move(*end, steps=5)
            if interrupt:
                page.evaluate("window.dispatchEvent(new Event('blur'))")
            page.mouse.up()
        assert page.locator('#dragLayer').is_hidden()

    # Freeze game time. A cancellation followed by a new press must work in the
    # same millisecond, without the old global click suppression window.
    press('#nav .training')
    press('[data-act="lesson:siege"]')
    knife = '#hand .card:has-text("菜刀")'
    weapon = '#p1 .gearIcon.weapon'
    drag(knife, weapon, interrupt=True)
    assert page.locator(weapon).count() == 1
    press(knife)
    assert page.locator('.preview [data-act="play"]').count() == 0
    drag(knife, '#hand .card:first-child')
    press('.preview .cancel')
    assert page.locator('.preview').count() == 0
    drag(knife, weapon)
    page.clock.fast_forward(3300)
    assert page.locator(weapon).count() == 0
    assert page.locator('#p1 .gearIcon.shield b').inner_text() == '3'
    assert page.locator('#p1 .hp strong:visible').inner_text() == '40'
    drag('#hand .card:has-text("草莓")', '#furnace')
    page.clock.fast_forward(1100)
    assert '草莓' in page.locator('#feed').inner_text()
    assert page.locator('#furnace').is_disabled()
    page.clock.fast_forward(2500)
    press('#commands .end')
    for _ in range(40):
        page.clock.fast_forward(4200)
        if page.locator('#commands .end:enabled').count():
            break
    assert page.locator('#furnace').is_enabled()
    press('#hand button')
    press('.preview .cancel')
    assert page.locator('.preview').count() == 0
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which('chromium'))
        for mobile in (False, True):
            check(chromium, sys.argv[1], mobile)
            print('Touch OK' if mobile else 'Mouse OK')
        chromium.close()
