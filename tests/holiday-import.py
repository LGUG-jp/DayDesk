"""Offline converter regressions with invented names, no network and no installed dependencies."""
import runpy, unittest
from pathlib import Path
convert=runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/update-holidays.py'))['convert']
HEADER="国民の祝日・休日月日,国民の祝日・休日名称\r\n"
ROWS=[f"2026/{m}/1,架空休日" for m in range(1,9)]
class Converter(unittest.TestCase):
    def test_encodings(self):
        for enc in ["cp932","utf-8-sig"]:
            result=convert((HEADER+"\r\n".join(reversed(ROWS))).encode(enc),8,2026,2026,"2026-12-22")
            self.assertEqual(result["entries"][0],("2026-01-01","架空休日"))
    def test_reject_damaged_or_missing(self):
        for raw in ["誤ったヘッダー\n"+'\n'.join(ROWS),HEADER+'\n'.join(ROWS[:-1]),
                    HEADER+'\n'.join(ROWS[:-1]+[ROWS[0]]),HEADER+'\n'.join(ROWS[:-1]+['2026/2/30,架空']),
                    HEADER+'\n'.join(ROWS[:-1]+['2026/8/1,'])]:
            with self.assertRaises(ValueError):convert(raw.encode(),8,2026,2026,"2026-12-22")
if __name__=="__main__":unittest.main()
