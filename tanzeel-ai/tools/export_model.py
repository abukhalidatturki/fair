"""Конвертирует модель Tarteel (tarteel-ai/whisper-base-ar-quran, Apache-2.0)
в ONNX для работы в браузере и на телефоне (transformers.js) и сжимает её (int8).

Запуск (нужны torch, transformers<5, optimum-onnx, onnxruntime, accelerate):
    python3 tools/export_model.py public/models/whisper-base-ar-quran

Результат — папка в формате transformers.js:
    config.json, generation_config.json, preprocessor_config.json, tokenizer*.json
    onnx/encoder_model_quantized.onnx, onnx/decoder_model_merged_quantized.onnx
"""

import json
import shutil
import sys
import tempfile
from pathlib import Path

from onnxruntime.quantization import QuantType, quantize_dynamic
from optimum.exporters.onnx import main_export
from optimum.onnx import merge_decoders
from transformers import AutoTokenizer, WhisperProcessor

MODEL = "tarteel-ai/whisper-base-ar-quran"


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    (out / "onnx").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        main_export(MODEL, output=tmp, task="automatic-speech-recognition-with-past")
        # Веса матриц и таблица слов в int8: модель в 4 раза меньше, точность почти та же.
        # Объединённый декодер напрямую не сжимается (операции вложены в ветвление If),
        # поэтому сжимаем два декодера по отдельности, а потом объединяем (общие веса — один раз).
        q = tmp / "q"
        q.mkdir()
        for name in ["encoder_model", "decoder_model", "decoder_with_past_model"]:
            src = tmp / f"{name}.onnx"
            if not src.exists():
                raise SystemExit(f"нет {src.name} — проверьте версию optimum-onnx")
            quantize_dynamic(
                src, q / f"{name}.onnx",
                weight_type=QuantType.QInt8, op_types_to_quantize=["MatMul", "Gather"],
            )
        shutil.copy(q / "encoder_model.onnx", out / "onnx" / "encoder_model_quantized.onnx")
        merge_decoders(
            q / "decoder_model.onnx", q / "decoder_with_past_model.onnx",
            save_path=out / "onnx" / "decoder_model_merged_quantized.onnx", strict=False,
        )
        for f in ["config.json", "generation_config.json", "preprocessor_config.json"]:
            shutil.copy(tmp / f, out / f)

    # Быстрый токенизатор (tokenizer.json) нужен transformers.js.
    AutoTokenizer.from_pretrained(MODEL).save_pretrained(out)
    WhisperProcessor.from_pretrained(MODEL).feature_extractor.save_pretrained(out)

    (out / "LICENSE-MODEL.txt").write_text(
        "Модель: tarteel-ai/whisper-base-ar-quran (Tarteel AI), лицензия Apache-2.0.\n"
        "https://huggingface.co/tarteel-ai/whisper-base-ar-quran\n"
        "Изменения: конвертация в ONNX и сжатие весов до int8 (tools/export_model.py).\n",
        encoding="utf-8",
    )
    sizes = {p.name: round(p.stat().st_size / 1e6, 1) for p in (out / "onnx").glob("*.onnx")}
    gen = json.loads((out / "generation_config.json").read_text())
    print("готово:", out, sizes)
    print("generation_config:", {k: gen.get(k) for k in ["forced_decoder_ids", "lang_to_id", "task_to_id", "is_multilingual"] if k in gen})


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "public/models/whisper-base-ar-quran"))
