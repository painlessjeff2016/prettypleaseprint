"""Native adapter contract, tested without downloading the Rust toolchain."""
import json
import os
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

@unittest.skipUnless(os.getenv("UNIVERSAL_ENGINE"), "Set UNIVERSAL_ENGINE to run native adapter tests")
class NativeWorkerIntegrationTests(unittest.TestCase):
    def test_actual_native_engine_single_pla_reference_and_layer_changes(self):
        fixtures = Path(__file__).with_name("fixtures")
        engine = Path(os.environ["UNIVERSAL_ENGINE"])
        target = json.loads((fixtures / "reference.json").read_text())
        target.update(printer_model="Flashforge AD5X", filament_colour=["#FFFFFF"],
                      filament_type=["PLA"], filament_settings_id=["White PLA"],
                      different_settings_to_system=["", "", ""],
                      inherits_group=["Process", "PLA", "Machine"],
                      pressure_advance=["0.025"], nozzle_temperature=["220"],
                      flush_volumes_matrix=["0"], flush_volumes_vector=["10", "20"])
        settings = json.loads((fixtures / "source-settings.json").read_text())
        settings["filament_type"] = ["ABS"] * len(settings["filament_colour"])
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, reference = root / "source.3mf", root / "default.3mf"
            with zipfile.ZipFile(reference, "w") as z:
                z.writestr("[Content_Types].xml", "<Types/>")
                z.writestr("Metadata/project_settings.config", json.dumps(target))
            with zipfile.ZipFile(source, "w") as z:
                z.writestr("[Content_Types].xml", "<Types/>")
                z.writestr("Metadata/project_settings.config", json.dumps(settings))
                for member, name in {
                    "3D/3dmodel.model": "main.model",
                    "3D/Objects/part.model": "part.model",
                    "Metadata/model_settings.config": "model_settings.config",
                    "Metadata/custom_gcode_per_layer.xml": "layer-changes.xml",
                }.items():
                    z.writestr(member, (fixtures / name).read_bytes())
            before = source.read_bytes()
            reference_before = reference.read_bytes()
            dest = root / "result"
            self.assertEqual(convert(source, dest, engine, 180, reference), "AD5X")
            self.assertEqual(source.read_bytes(), before)
            self.assertEqual(reference.read_bytes(), reference_before)
            with zipfile.ZipFile(dest / "converted.3mf") as z:
                converted = json.loads(z.read("Metadata/project_settings.config"))
                self.assertEqual(converted["filament_colour"], settings["filament_colour"])
                self.assertEqual(converted["filament_type"], ["PLA"] * len(settings["filament_colour"]))
                self.assertEqual(converted["nozzle_temperature"], ["220"] * len(settings["filament_colour"]))
                self.assertEqual(z.read("Metadata/custom_gcode_per_layer.xml"), (fixtures / "layer-changes.xml").read_bytes())
            self.assertIn("Automatic material substitution: ABS -> PLA", (dest / "conversion.report.txt").read_text())
