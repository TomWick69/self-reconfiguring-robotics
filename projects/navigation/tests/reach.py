"""Reach controls the way a person does. Menus, panel tabs and the edit bar are
opened with their own buttons before the control inside them is used."""


class Reach:
    """A Playwright page whose actions first open whatever hides their target."""

    def __init__(self, page):
        self._page = page

    def __getattr__(self, name):
        return getattr(self._page, name)

    def reach(self, selector):
        page = self._page
        place = page.evaluate("""selector => {
          const el = document.querySelector(selector);
          const pane = el?.closest('[role=tabpanel]');
          return {
            menu: el?.closest('[popover]')?.id,
            panel: !!el?.closest('#panel')?.hidden,
            tab: pane?.hidden ? pane.id : null,
            tools: !!el?.closest('#tools')?.hidden,
          }
        }""", selector)
        if place['menu']:
            page.click('[popovertarget=' + place['menu'] + ']')
        if place['panel']:
            page.click('#panelToggle')
        if place['tab']:
            page.click('[data-scroll=' + place['tab'] + ']')
        if place['tools']:
            page.click('#editMap')
        return place['menu']

    def _act(self, name, selector, *args, **options):
        menu = self.reach(selector)
        result = getattr(self._page, name)(selector, *args, **options)
        # Leave the scene uncovered for the next pointer action.
        if menu and self._page.evaluate("id => document.getElementById(id)?.matches(':popover-open')", menu):
            self._page.click('[popovertarget=' + menu + ']')
        return result

    def click(self, selector, **options):
        return self._act('click', selector, **options)

    def check(self, selector, **options):
        return self._act('check', selector, **options)

    def uncheck(self, selector, **options):
        return self._act('uncheck', selector, **options)

    def select_option(self, selector, *args, **options):
        return self._act('select_option', selector, *args, **options)

    def fill(self, selector, *args, **options):
        return self._act('fill', selector, *args, **options)

    def press(self, selector, *args, **options):
        return self._act('press', selector, *args, **options)
