"""Writes fixtures/performance-entries.xlsx: 120 dogs, 170 entries in five classes, for an import into a
test competition. Handlers and dogs are made up (the addresses are on example.com), so no personal data.

    python loadtest/make-entries.py

Classes the competition needs (the names the import matches on):
    Agilityklass A  Small, Medium, Large      30 + 45 + 45 entries
    Hoppklass B     Medium, Large             25 + 25 entries (dogs that also run Agilityklass A)
"""
import random
from pathlib import Path

from openpyxl import Workbook

random.seed(122)  # the same file every time

FIRST = ["Anna", "Erik", "Maria", "Johan", "Karin", "Lars", "Eva", "Per", "Sara", "Olof", "Linda", "Nils",
         "Helena", "Mats", "Ida", "Anders", "Elin", "Jonas", "Åsa", "Henrik"]
LAST = ["Andersson", "Johansson", "Karlsson", "Nilsson", "Eriksson", "Larsson", "Olsson", "Persson",
        "Svensson", "Gustafsson", "Pettersson", "Jonsson", "Lindberg", "Lindström", "Bergström"]
DOG = ["Molly", "Findus", "Saga", "Zeb", "Buster", "Luna", "Ture", "Nova", "Bella", "Fenix", "Wilma", "Loke",
       "Tuva", "Max", "Ronja", "Sixten", "Ella", "Charlie", "Lisa", "Pelle", "Disa", "Milo", "Lykke", "Bamse"]
BREED = ["Border collie", "Shetland sheepdog", "Jack russell terrier", "Pudel", "Australian shepherd",
         "Blandras", "Kelpie", "Cocker spaniel", "Tax", "Golden retriever"]

# (size column, how many dogs, how many of them also run Hoppklass B)
GROUPS = [("Small", 30, 0), ("Medium", 45, 25), ("Large", 45, 25)]

rows = []
n = 0
for size, count, also_jumping in GROUPS:
    for i in range(count):
        n += 1
        classes = ["Agilityklass A"] + (["Hoppklass B"] if i < also_jumping else [])
        rows.append([
            random.choice(FIRST),
            f"{random.choice(LAST)}{n}",           # the number keeps every handler and dog distinct
            f"perf{n}@example.com",
            f"{random.choice(DOG)} {n}",
            random.choice(BREED),
            f"{random.randint(2015, 2023)}-{random.randint(1, 12):02d}-{random.randint(1, 28):02d}",
            size,
            ", ".join(classes),
        ])

wb = Workbook()
ws = wb.active
ws.append(["Förarens förnamn", "Förarens efternamn", "Epost", "Hundens tilltalsnamn",
           "Hundens ras (valfri)", "Född", "Hundens storlek", "Klasser"])
for row in rows:
    ws.append(row)

out = Path(__file__).parent / "fixtures" / "performance-entries.xlsx"
out.parent.mkdir(exist_ok=True)
wb.save(out)
print(f"{len(rows)} dogs, {sum(len(r[7].split(', ')) for r in rows)} entries -> {out}")
