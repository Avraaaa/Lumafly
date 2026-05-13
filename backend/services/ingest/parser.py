import io
import pandas as pd
from typing import List, Dict, Any, Tuple
from services.ingest.normalizer import normalize_inventory_dataframe

REQUIRED_COLUMNS = {'name', 'price'}

def parse_inventory_file(file_contents: bytes, filename: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse CSV/Excel, validate, and return valid records and errors."""
    try:
        if filename.endswith('.csv'):
            df = pd.read_csv(io.BytesIO(file_contents))
        elif filename.endswith(('.xls', '.xlsx')):
            df = pd.read_excel(io.BytesIO(file_contents))
        else:
            raise ValueError("Unsupported file format. Use CSV or Excel.")
    except Exception as e:
        raise ValueError(f"Failed to read file: {str(e)}")
        
    df.columns = df.columns.str.strip().str.lower()
    
    # Check required columns
    missing_cols = REQUIRED_COLUMNS - set(df.columns)
    if missing_cols:
        raise ValueError(f"Missing required columns: {', '.join(missing_cols)}")
        
    df = normalize_inventory_dataframe(df)
    
    valid_records = []
    errors = []
    
    # Validate each row
    for index, row in df.iterrows():
        # Replace NaN with None for JSON serialization
        row_dict = {k: (None if (not isinstance(v, str) and pd.isna(v)) else v) for k, v in row.to_dict().items()}
        row_errors = []
        
        name_val = row_dict.get('name')
        if name_val is None or not str(name_val).strip():
            row_errors.append("Name is required")
            
        price_val = row_dict.get('price')
        if price_val is None or float(price_val) < 0:
            row_errors.append("Price must be a positive number")
            
        if row_errors:
            errors.append({
                "row": index + 2, # +1 for 0-index, +1 for header
                "data": row_dict,
                "reasons": row_errors
            })
        else:
            valid_records.append({
                "name": str(row_dict.get('name')).strip(),
                "sku": str(row_dict.get('sku', '')).strip() if pd.notna(row_dict.get('sku')) else None,
                "category": str(row_dict.get('category', 'Uncategorized')).strip(),
                "price": float(row_dict.get('price')),
                "stock_qty": int(row_dict.get('stock_qty', 0)),
                "description": str(row_dict.get('description', '')).strip()
            })
            
    return valid_records, errors
