from pathlib import Path

script = Path("scripts/build-skia.js")
source = script.read_text()
for old, new in [
    ('"-march=sandybridge", "-mevex512"', '"-mcpu=baseline", "-DHWY_COMPILE_ONLY_STATIC"'),
    ('ExtraCflags = `"--target=x86_64-linux-musl", "-fPIC"`',
     'ExtraCflags = `"--target=x86_64-linux-musl", "-fPIC", "-mcpu=baseline"`'),
    ('ninja -C ${OUTPUT_PATH}', 'ninja -j2 -C ${OUTPUT_PATH}'),
]:
    if source.count(old) != 1:
        raise ValueError(f"Unexpected upstream build script near {old}")
    source = source.replace(old, new)
script.write_text(source)

# Select the same baseline-only color transforms as non-x64 targets.
cms = Path("skia/modules/skcms/BUILD.gn")
source = cms.read_text()
enabled = 'enabled = current_cpu == "x64" && target_os != "android"'
disabled = 'if (target_cpu != "x64" || target_os == "android")'
if source.count(enabled) != 2 or source.count(disabled) != 1:
    raise ValueError("Unexpected skcms dispatch configuration")
cms.write_text(source.replace(enabled, "enabled = false").replace(disabled, "if (true)"))

gn = Path("skia/BUILD.gn")
gn.write_text(gn.read_text().replace('  defines += [ "SK_ENABLE_AVX512_OPTS" ]', '')
              .replace('    ":skx",', ''))
