"""Exercise first-use file selection in the packaged HTML with no patient data."""
import shutil
import unittest
from pathlib import Path
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class FirstUse(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with ZipFile(ROOT / 'Traceform-offline.zip') as archive:
            cls.html = archive.read('Traceform.html').decode('utf-8')
        cls.runtime = sync_playwright().start()
        cls.browser = cls.runtime.chromium.launch(executable_path=shutil.which('chromium'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.runtime.stop()

    def setUp(self):
        self.page = self.browser.new_page(offline=True)
        self.addCleanup(self.page.close)
        self.errors = []
        self.page.on('pageerror', lambda err: self.errors.append(str(err)))
        self.page.set_content(self.html)
        # Changing an output first would mask an uninitialised selection.
        self.assertEqual(self.page.locator('input:checked').count(), 3)

    def assert_file_received(self):
        # A deliberately invalid PDF should reach validation immediately.
        error = self.page.locator('#error')
        error.wait_for(state='visible', timeout=3000)
        self.assertIn('does not appear to be a PDF', error.inner_text())
        self.assertEqual(self.errors, [])

    def test_choose_first(self):
        with self.page.expect_file_chooser(timeout=3000) as chooser:
            self.page.get_by_role('button', name='Choose PDF').click()
        chooser.value.set_files(dict(name='sample.pdf', mimeType='application/pdf', buffer=b'example'))
        self.assert_file_received()

    def test_drop_first(self):
        self.page.locator('#drop').evaluate("""zone => {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(new File(['example'], 'sample.pdf', {type: 'application/pdf'}));
            for (const event of ['dragover', 'drop']) {
                zone.dispatchEvent(new DragEvent(event, {dataTransfer, bubbles: true, cancelable: true}));
            }
        }""")
        self.assert_file_received()


if __name__ == '__main__':
    unittest.main()
