import pandas as pd

def normalize_inventory_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Normalize CSV/Excel dataframe: lowercase headers, dedup SKUs, format prices."""
    # Strip whitespace and lowercase column names
    df.columns = df.columns.str.strip().str.lower()
    
    # Required columns check done in parser
    
    # Deduplicate by SKU (keep last)
    if 'sku' in df.columns:
        df = df.drop_duplicates(subset=['sku'], keep='last')
        
    # Fill NA values
    if 'stock_qty' in df.columns:
        df['stock_qty'] = df['stock_qty'].fillna(0).astype(int)
        
    if 'price' in df.columns:
        # Convert to numeric, coerce errors to NaN
        df['price'] = pd.to_numeric(df['price'], errors='coerce')
        
    if 'category' in df.columns:
        df['category'] = df['category'].fillna('Uncategorized').astype(str).str.strip()
        
    if 'description' in df.columns:
        df['description'] = df['description'].fillna('').astype(str)
        
    return df
