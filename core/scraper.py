import pandas as pd
from bs4 import BeautifulSoup
import requests
from io import StringIO
from datetime import datetime, timedelta
import random


# -----------------------------------------
# Hidden Input Parser
# -----------------------------------------
def get_hidden(soup):
    return {inp.get("name"): inp.get("value", "") 
            for inp in soup.find_all("input", {"type": "hidden"}) 
            if inp.get("name")}


# -----------------------------------------
# Mock Veri Oluşturucu
# -----------------------------------------
def generate_mock_data(start_date, end_date, row_count=2000):
    tp_names = ["T700", "P8"]
    reader_ids = {"T700": 69, "P8": 48}
    reader_names = {
        69: "(T700) Selectivity In-2",
        48: "(P8) Selectivity Out"
    }

    dolly_ids = [f"D{str(i).zfill(3)}" for i in range(1, 900)]
    body_numbers = [str(i) for i in range(83000, 87000)]
    V078_vals = ["0M", "1Q", "1P", "1M"]
    BG02_vals = ["T", "P", "D", "-"]

    # Tarih aralığı
    dt1 = datetime.strptime(start_date, "%d.%m.%Y")
    dt2 = datetime.strptime(end_date, "%d.%m.%Y")
    total_days = (dt2 - dt1).days + 1

    rows = []

    used_body_numbers = set()  # artık global takip (günler arası kullanılmaz)

    for day_offset in range(total_days):
        current_day = dt1 + timedelta(days=day_offset)

        # Günlük araç sayısı 15–40 arası (capacity max 40)
        daily_vehicle_count = random.randint(15, 40)

        # Gün için kullanılabilir body_no'lar
        available_bodies = [b for b in body_numbers if b not in used_body_numbers]

        if len(available_bodies) < daily_vehicle_count:
            daily_vehicle_count = len(available_bodies)

        todays_bodies = random.sample(available_bodies, daily_vehicle_count)

        # bu gün kullanılan body'ler artık genel olarak kullanılamaz
        for b in todays_bodies:
            used_body_numbers.add(b)

        # Her araç için Giriş + Çıkış (2 satır)
        for body in todays_bodies:
            # Giriş zamanı
            in_time = datetime(
                year=current_day.year,
                month=current_day.month,
                day=current_day.day,
                hour=random.randint(0, 23),
                minute=random.randint(0, 59),
                second=random.randint(0, 59)
            )

            # Çıkış zamanı (girişten sonra)
            out_time = in_time + timedelta(minutes=random.randint(5, 180))

            # Giriş kaydı
            rows.append({
                "READ_DATETIME": in_time.strftime("%d.%m.%Y %H:%M:%S"),
                "RFID_READER_ID": 69,
                "TP_NAME": "T700",
                "RFID_READER_NAME": reader_names[69],
                "DOLLY_ID": random.choice(dolly_ids),
                "BODY_NO": body,
                "V078": random.choice(V078_vals),
                "BG02": random.choice(BG02_vals)
            })

            # Çıkış kaydı
            rows.append({
                "READ_DATETIME": out_time.strftime("%d.%m.%Y %H:%M:%S"),
                "RFID_READER_ID": 48,
                "TP_NAME": "P8",
                "RFID_READER_NAME": reader_names[48],
                "DOLLY_ID": random.choice(dolly_ids),
                "BODY_NO": body,
                "V078": random.choice(V078_vals),
                "BG02": random.choice(BG02_vals)
            })

    df = pd.DataFrame(rows)
    df = df.sort_values("READ_DATETIME")
    return df



# -----------------------------------------
# Ana Veri Çekme Fonksiyonu (mode switch)
# -----------------------------------------
def fetch_data(start_date, end_date, mode=0):
    """
    mode = 1 → URL'den gerçek veri çeker
    mode = 0 → Mock (random) veri üretir
    """

    # ---------------------------------------------------------------
    # 1. MOCK MODU
    # ---------------------------------------------------------------
    if mode == 0:
        print("🔄 MOCK MODE: Random RFID verisi oluşturuluyor...")
        return generate_mock_data(start_date, end_date, row_count=2000)

    # ---------------------------------------------------------------
    # 2. REAL (URL) MODU
    # ---------------------------------------------------------------
    print("🌐 REAL MODE: URL'den veri çekiliyor...")

    session = requests.Session()
    session.headers.update({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    })

    # Giriş sayfası
    resp = session.get("http://idtag.tmmt.com/RFID/Account/Login.aspx", timeout=10)
    soup = BeautifulSoup(resp.text, "html.parser")

    login_payload = get_hidden(soup)
    login_payload.update({
        "ctl00$MainContent$LoginUser$UserName": "YIGIT",
        "ctl00$MainContent$LoginUser$Password": "2345",
        "ctl00$MainContent$LoginUser$LoginButton": "Oturum Aç",
        "__EVENTTARGET": "",
        "__EVENTARGUMENT": ""
    })

    session.post("http://idtag.tmmt.com/RFID/Account/Login.aspx", data=login_payload, timeout=10)

    dt1 = datetime.strptime(start_date, "%d.%m.%Y")
    dt2 = datetime.strptime(end_date, "%d.%m.%Y")

    all_data = []

    for i in range(1, (dt2 - dt1).days):
        target_day = dt1 + timedelta(days=i)

        bas_tarih = (target_day - timedelta(days=1)).strftime("%d.%m.%Y")
        bit_tarih = (target_day + timedelta(days=1)).strftime("%d.%m.%Y")

        

        query_payload = get_hidden(soup)
        query_payload.update({
            "__EVENTTARGET": "",
            "__EVENTARGUMENT": "",
            "ctl00$MainContent$txtBasTarih": bas_tarih,
            "ctl00$MainContent$txtBitTarih": bit_tarih,
            "ctl00$MainContent$dlShiftSelection": "0",
            "ctl00$MainContent$dlOkuyucular": "69",
            "ctl00$MainContent$dlOkuyucular2": "48",
            "ctl00$MainContent$txtMesaj1": "V078",
            "ctl00$MainContent$txtMesaj2": "BG02",
            "ctl00$MainContent$txtRecordCount": "",
            "ctl00$MainContent$btnDownload": "CSV"
        })

        resp2 = session.get("http://idtag.tmmt.com/RFID/TagOkumaSorgu.aspx", timeout=10)
        soup = BeautifulSoup(resp2.text, "html.parser")
        query_payload.update(get_hidden(soup))

          # Sorguyu gönder
        session.post("http://idtag.tmmt.com/RFID/TagOkumaSorgu.aspx", data=query_payload, timeout=10)

        # CSV dosyasını indir
        resp_csv = session.get("http://idtag.tmmt.com/RFID/SaveCSV.aspx", timeout=10)

        df = pd.read_csv(
            StringIO(resp_csv.content.decode('utf-8')),
            sep=',',
            engine='python',
            on_bad_lines='skip'
        )
        df = df.replace(r'^="(.*)"$', r'\1', regex=True)
        all_data.append(df)

    merged_df = pd.concat(all_data, ignore_index=True)
    
    merged_df = merged_df.drop_duplicates()
    merged_df['READ_DATETIME'] = pd.to_datetime(
    merged_df['READ_DATETIME'], format='%d.%m.%Y %H:%M:%S'
    )
    merged_df = merged_df.sort_values(by='READ_DATETIME').reset_index(drop=True)
    print(merged_df.head())
    # data formatında 11.11.2025 04:50:12 şeklinde geliyor!!!
    return merged_df