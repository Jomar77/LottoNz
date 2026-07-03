"""
Web scrapers for collecting lottery data

Note: submodules are imported explicitly by consumers (e.g.
``from src.scrapers.mylotto_scraper import ...``). The package __init__ must
not eagerly import side-effectful modules — ``mylotto_scraper`` and
``scheduler`` pull in selenium, call load_dotenv(), and configure logging
at import time.
"""

__all__: list = []
