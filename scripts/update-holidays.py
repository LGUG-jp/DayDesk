"""Convert an independently obtained Cabinet Office CSV, never fetch at runtime."""
import argparse, csv, datetime as dt, io, json, pathlib, re
from collections import Counter

def convert(raw, count, first, last, retrieved):
    if len(raw) > 1024*1024: raise ValueError("CSVが大きすぎます")
    try: text = raw.decode("utf-8-sig")
    except UnicodeDecodeError: text = raw.decode("cp932")
    lines = csv.reader(io.StringIO(text), strict=True)
    if next(lines, None) != ["国民の祝日・休日月日","国民の祝日・休日名称"]: raise ValueError("見出しが不正です")
    days = {}
    for row in lines:
        if not row: continue
        if len(row) != 2 or not re.fullmatch(r"\d{4}/\d{1,2}/\d{1,2}",row[0]): raise ValueError("行が不正です")
        day=dt.date(*map(int,row[0].split("/"))).isoformat()
        if day in days or not row[1].strip() or len(row[1])>100 or any(ord(c)<32 for c in row[1]): raise ValueError("日付が重複または名称が不正です")
        days[day]=row[1].strip()
    years=Counter(int(k[:4]) for k in days)
    if (len(days)!=count or not 1 <= count <= 5000 or set(years)!=set(range(first,last+1))
        or any(n<8 or n>30 for n in years.values())): raise ValueError("件数または収録年が一致しません")
    entries=sorted(days.items())
    # Non-security checksum to catch accidental edits to the shipped file.
    h=2166136261
    for value in (day+"="+name+"\n" for day,name in entries):
        for c in value.encode("utf8"): h=((h^c)*16777619)&0xffffffff
    return dict(first=first,last=last,count=count,retrieved=dt.date.fromisoformat(retrieved).isoformat(),
        converted=dt.date.today().isoformat(),checksum=h,entries=entries)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv",type=pathlib.Path)
    p.add_argument("--count",type=int,required=True);p.add_argument("--first",type=int,required=True);p.add_argument("--last",type=int,required=True)
    p.add_argument("--retrieved",required=True)
    p.add_argument("--output",type=pathlib.Path,default=pathlib.Path("assets/holidays/japan.js"))
    a=p.parse_args();data=convert(a.csv.read_bytes(),a.count,a.first,a.last,a.retrieved)
    output="// 内閣府の公式CSVから生成。出典・再生成手順: docs/holidays.md\n"+'globalThis.TaskPaletteHolidayData='+json.dumps(data,ensure_ascii=False,separators=(",",":"))+";\n"
    a.output.write_text(output,encoding="utf-8")
