import sys
import os
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))
from flask import Flask, request, jsonify, render_template, send_file
from core.scraper import fetch_data
from core.analyzer import Analyzer
import pandas as pd
import io
from openpyxl.chart import LineChart, BarChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl import Workbook
from typing import Optional, Dict, Any, Tuple, Union

analyzer = Analyzer()

app = Flask(__name__, template_folder='templates', static_folder='static')
EXCEL_PATH = "N:\\Paint Dpt\\50 PROJE\\SEQUENCE T6-P3-P9 %\\DataPoint.xlsx"

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/pages/<page_name>')
def load_page(page_name):
    try:
        return render_template(f'pages/{page_name}.html')
    except:
        return "Sayfa bulunamadı", 404
        
@app.route('/fetch-data', methods=['POST'])
def fetch_data_endpoint():
    data: Optional[Dict[str, Any]] = request.json
    if data is None:
        return jsonify({'error': 'No data provided'}), 401
        
    print(f"fetch-data endpoint: {data}")
    start_date = data.get('start_date')
    end_date = data.get('end_date')
    if not start_date or not end_date:
        return jsonify({'error': 'Start and end dates are required'}), 402

    try:
        # Convert dates to DD.MM.YYYY format expected by the website
        start_date_formatted = pd.to_datetime(start_date).strftime('%d.%m.%Y')
        end_date_formatted = pd.to_datetime(end_date).strftime('%d.%m.%Y')
        df = fetch_data(start_date_formatted, end_date_formatted)
        
        # Check if df is valid
        if df is None or df.empty:
            return jsonify({'error': 'No data retrieved from source'}), 403

        # Convert READ_DATETIME to datetime
        # print(df['READ_DATETIME'].head())
        # df['READ_DATETIME'] = pd.to_datetime(df['READ_DATETIME'], format='%d.%m.%Y %H:%M:%S', dayfirst=True, errors='coerce')

        # Make sure df is a DataFrame
        if not isinstance(df, pd.DataFrame):
            df = pd.DataFrame(df)
            
        result: Union[Tuple[pd.DataFrame, int], None] = analyzer.selectivity_analysis(df)
        if result is None:
            return jsonify({'error': 'Failed to analyze data'}), 500
            
        selectivity_df, current_selectivity = result

        # Add SHIFT column based on hour
        def get_shift(hour):
            if 0 <= hour <= 7:
                return '1. Vardiya'
            elif 8 <= hour <= 15:
                return '2. Vardiya'
            elif 16 <= hour <= 23:
                return '3. Vardiya'
            # Default fallback for unexpected values
            return '3. Vardiya'

        # Store original format for fallback
        original_read_datetime = selectivity_df['READ_DATETIME'].copy()
        
        # Convert to datetime for processing
        selectivity_df['READ_DATETIME'] = pd.to_datetime(selectivity_df['READ_DATETIME'], 
                                     format='%d.%m.%Y %H:%M:%S', 
                                     dayfirst=True, 
                                     errors='coerce')
        
        # Add SHIFT column based on hour
        selectivity_df['SHIFT'] = selectivity_df['READ_DATETIME'].dt.hour.apply(get_shift)

        shift_stats_result = analyzer.analyze_shift_data(selectivity_df, start_date, end_date)
        overall_shift_stats = shift_stats_result.get('overall', {})
        daily_shift_stats = shift_stats_result.get('daily', {})

        # Calculate current_selectivity as the last selectivity value of the last date
        # Get the end date
        end_date_dt = pd.to_datetime(end_date)
        
        # Filter data for the end date only
        end_date_data = selectivity_df[selectivity_df['READ_DATETIME'].dt.date == end_date_dt.date()]
        
        if not end_date_data.empty:
            # Sort by READ_DATETIME and get the last SELECTIVITY value
            end_date_data_sorted = end_date_data.sort_values('READ_DATETIME')
            current_selectivity = float(end_date_data_sorted.iloc[-1]['SELECTIVITY']) if not pd.isna(end_date_data_sorted.iloc[-1]['SELECTIVITY']) else current_selectivity
        # If no data for end date, use the original current_selectivity

        # Format all dates consistently as DD.MM.YYYY HH:MM:SS
        # Ensure all are datetime objects first
        selectivity_df['READ_DATETIME'] = pd.to_datetime(selectivity_df['READ_DATETIME'], 
                                     format='%d.%m.%Y %H:%M:%S', 
                                     dayfirst=True, 
                                     errors='coerce')
        
        # Format all valid dates consistently as DD.MM.YYYY HH:MM:SS
        formatted_dates = selectivity_df['READ_DATETIME'].dt.strftime('%d.%m.%Y %H:%M:%S')
        
        # For any NaN values (parse failures), try to fix the original format
        nan_mask = formatted_dates.isna()
        if nan_mask.any():
            # Try to parse original dates with different formats
            for idx in selectivity_df[nan_mask].index:
                orig_str = str(original_read_datetime.iloc[idx])
                # Try to parse and reformat
                try:
                    parsed = pd.to_datetime(orig_str, format='%d.%m.%Y %H:%M:%S', dayfirst=True, errors='coerce')
                    if not pd.isna(parsed):
                        formatted_dates.iloc[idx] = parsed.strftime('%d.%m.%Y %H:%M:%S')
                    else:
                        # Last resort: keep original but ensure format consistency
                        formatted_dates.iloc[idx] = orig_str
                except:
                    formatted_dates.iloc[idx] = orig_str
        
        selectivity_df['READ_DATETIME'] = formatted_dates
        # Convert DataFrame to list of dicts for JSON
        data_list = selectivity_df.to_dict(orient='records')
        
        return jsonify({
            'data': data_list,
            'selectivity': current_selectivity,
            'shift_stats': overall_shift_stats,
            'daily_shift_stats': daily_shift_stats
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/fetch-sequence-data', methods=['POST'])
def fetch_sequence_data_endpoint():
    data: Optional[Dict[str, Any]] = request.json
    if data is None:
        return jsonify({'error': 'No data provided'}), 401
        
    start_date = data.get('start_date')
    end_date = data.get('end_date')
    if not start_date or not end_date:
        return jsonify({'error': 'Start and end dates are required'}), 402

    try:
        # Excel dosyasını oku - önce mevcut dizinde, sonra EXCEL_PATH'in olduğu klasörde ara
        excel_path = "N:\\Paint Dpt\\50 PROJE\\SEQUENCE T6-P3-P9 %\\DataPoint.xlsx"
        if not os.path.exists(excel_path):
            # EXCEL_PATH'in olduğu klasörde ara
            excel_dir = os.path.dirname(EXCEL_PATH) if EXCEL_PATH else os.getcwd()
            excel_path = os.path.join(excel_dir, "sequence_Data.xlsx")
            if not os.path.exists(excel_path):
                # Proje klasöründe ara
                excel_path = os.path.join(os.path.dirname(__file__), "sequence_Data.xlsx")
                if not os.path.exists(excel_path):
                    return jsonify({'error': f'Excel file not found. Searched in: {excel_path}'}), 404
        
        df = pd.read_excel(excel_path)
        
        # Sütun isimlerini kontrol et ve düzelt
        df.columns = df.columns.str.strip()
        
        # P9 sütunu boşluklu olabilir, düzelt
        if 'P 9' in df.columns:
            df.rename(columns={'P 9': 'P9'}, inplace=True)
        if 'P9' not in df.columns and 'P9 ' in df.columns:
            df.rename(columns={'P9 ': 'P9'}, inplace=True)
        
        # TARIH sütununu datetime'a çevir - farklı formatları dene
        if 'TARIH' in df.columns:
            df['TARIH'] = pd.to_datetime(df['TARIH'], format='%d.%m.%Y', errors='coerce')
            # Eğer başarısız olursa, otomatik parse dene
            if df['TARIH'].isna().any():
                df['TARIH'] = pd.to_datetime(df['TARIH'], errors='coerce')
        
        # Tarih aralığına göre filtrele
        start_date_dt = pd.to_datetime(start_date)
        end_date_dt = pd.to_datetime(end_date)
        
        filtered_df = df[(df['TARIH'] >= start_date_dt) & (df['TARIH'] <= end_date_dt)].copy()
        
        if filtered_df.empty:
            return jsonify({'error': 'No data found for selected date range'}), 404
        
        # Tarihe göre sırala
        filtered_df = filtered_df.sort_values('TARIH')
        
        # Gün bazlı grupla (her gün için bir kayıt)
        result_data = []
        for _, row in filtered_df.iterrows():
            result_data.append({
                'TARIH': row['TARIH'].strftime('%d.%m.%Y'),
                'T6': float(row['T6']) if pd.notna(row['T6']) else 0,
                'P3': float(row['P3']) if pd.notna(row['P3']) else 0,
                'P9': float(row['P9']) if pd.notna(row['P9']) else 0
            })
        
        return jsonify({
            'data': result_data
        })
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    app.run(host="0.0.0.0", port=8002, debug=True)
