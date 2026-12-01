"""Публикует собранный сайт (dist/, вместе с моделью) как статическую страницу
(Space) на Hugging Face.

Запуск:  npm run build && HF_TOKEN=hf_... python3 tools/deploy_hf.py [имя-страницы]
Нужен пакет huggingface_hub и ключ с правом записи (Write).
"""

import os
import re
import sys
from pathlib import Path

from huggingface_hub import HfApi

DIST = Path(__file__).resolve().parent.parent / "dist"

# Заголовки изоляции: без них модель в браузере считается в один поток (в 2 раза медленнее).
README = """---
title: Tanzeel AI
emoji: 📖
colorFrom: yellow
colorTo: gray
sdk: static
app_file: index.html
pinned: false
custom_headers:
  cross-origin-embedder-policy: require-corp
  cross-origin-opener-policy: same-origin
  cross-origin-resource-policy: cross-origin
---

# Tanzeel AI

Чтение и заучивание Корана с проверкой по голосу (прототип).

- Текст Корана: «Энциклопедия Корана» quranenc.com через пакет quran-json (CC BY-SA 4.0).
- Модель распознавания: [tarteel-ai/whisper-base-ar-quran](https://huggingface.co/tarteel-ai/whisper-base-ar-quran)
  (Tarteel AI, Apache-2.0), сконвертирована в ONNX и сжата до int8.
- Шрифт: Amiri Quran (SIL OFL 1.1).
"""


def main() -> None:
    if not (DIST / "index.html").exists():
        raise SystemExit("нет dist/index.html — сначала npm run build")
    if not (DIST / "models" / "whisper-base-ar-quran" / "onnx").exists():
        raise SystemExit("в dist нет модели — сначала npm run model, затем npm run build")
    space = sys.argv[1] if len(sys.argv) > 1 else "tanzeel-ai"
    api = HfApi(token=os.environ.get("HF_TOKEN"))
    user = api.whoami()["name"]
    repo_id = f"{user}/{space}"
    api.create_repo(repo_id, repo_type="space", space_sdk="static", exist_ok=True)
    (DIST / "README.md").write_text(README, encoding="utf-8")
    api.upload_folder(
        folder_path=DIST,
        repo_id=repo_id,
        repo_type="space",
        commit_message="Tanzeel AI: обновление сайта",
        delete_patterns=["assets/*"],  # старые файлы сборки с другими хешами
    )
    host = re.sub(r"[^a-z0-9]+", "-", f"{user}-{space}".lower())
    print(f"страница: https://huggingface.co/spaces/{repo_id}")
    print(f"сайт:     https://{host}.static.hf.space")


if __name__ == "__main__":
    main()
