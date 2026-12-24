"""Run this cell in a Kaggle Notebook to install and launch KaggleUI.

Kaggle Notebook settings:
- Accelerator: GPU T4 x2 if available (or another available accelerator)
- Internet: On

After launch, copy the printed base URL and API key into Netlify environment
variables KAGGLEUI_BASE_URL and KAGGLEUI_API_KEY. Treat both as secrets.
"""

import subprocess
import sys

INSTALL_COMMAND = [
    "bash",
    "-lc",
    "curl -fsSL https://raw.githubusercontent.com/UltraFEmotes/KaggleUI/main/install.sh | bash",
]

print("Installing KaggleUI...")
subprocess.run(INSTALL_COMMAND, check=True)

print("Launching KaggleUI. Keep this notebook session running while using Heavy AI.")
import kaggleui
kaggleui.launch()
