"""Native adapter contract, tested without downloading the Rust toolchain."""
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from convert import convert
from test_convert import sample_3mf

class UniversalAdapterTests(unittest.TestCase):
    def test_native_report_and_suffix(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.3mf"
            reference = root / "reference.3mf"
            sample_3mf(source)
            sample_3mf(reference)
            original = source.read_bytes()
            engine = root / "fake-native"
            engine.write_text("""#!/usr/bin/env python3
import json, shutil, sys
if '--printer-suffix' in sys.argv:
    print('C5P')
else:
    shutil.copyfile(sys.argv[1], sys.argv[sys.argv.index('--output') + 1])
    print(json.dumps({'warnings': ['Automatic material substitution: ABS -> PLA']}))
""")
            engine.chmod(0o755)
            dest = root / "result"
            self.assertEqual(convert(source, dest, engine, 10, reference), "C5P")
            self.assertEqual(source.read_bytes(), original)
            self.assertEqual((dest / "converted.3mf").read_bytes(), original)
            self.assertIn("ABS -> PLA", (dest / "conversion.report.txt").read_text())
            with self.assertRaises(FileExistsError):
                convert(source, dest, engine, 10, reference)

    def test_missing_reference(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            engine = root / "engine"
            engine.touch()
            with self.assertRaisesRegex(ValueError, "reference not found"):
                convert(root / "source.3mf", root / "result", engine, 10, root / "missing.3mf")
