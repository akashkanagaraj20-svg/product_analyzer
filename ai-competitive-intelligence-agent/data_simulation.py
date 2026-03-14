import pandas as pd
import numpy as np
import os
from datetime import datetime, timedelta

def simulate_data():
    # --- Generate Reviews Data ---
    reviews_data = [
        {"product_id": "PROD_01", "review_text": "Battery life is terrible, died after 2 hours.", "rating": 1, "date": "2023-10-01"},
        {"product_id": "PROD_01", "review_text": "Love the sound quality, but the battery requires constant charging.", "rating": 3, "date": "2023-10-05"},
        {"product_id": "PROD_01", "review_text": "Material feels cheap and durability is an issue. It broke fast.", "rating": 2, "date": "2023-10-10"},
        {"product_id": "PROD_01", "review_text": "Amazing product! Sound is crystal clear, very happy.", "rating": 5, "date": "2023-10-12"},
        {"product_id": "PROD_01", "review_text": "Shipping was very delayed, got it 2 weeks late.", "rating": 2, "date": "2023-10-15"},
        {"product_id": "PROD_01", "review_text": "Best headphones ever, no complaints here. Material is premium.", "rating": 5, "date": "2023-10-20"},
        {"product_id": "PROD_01", "review_text": "Battery drains way too quickly on standby.", "rating": 1, "date": "2023-10-22"},
        {"product_id": "PROD_01", "review_text": "The durability of the hinges is extremely poor.", "rating": 1, "date": "2023-10-25"},
        {"product_id": "PROD_01", "review_text": "Decent pair, but material quality could be upgraded for the price.", "rating": 3, "date": "2023-10-28"},
        {"product_id": "PROD_01", "review_text": "Battery issues ruin an otherwise good device.", "rating": 2, "date": "2023-10-30"},
        {"product_id": "PROD_01", "review_text": "Very positive experience! Easy setup and sounds great.", "rating": 5, "date": "2023-11-01"},
        {"product_id": "PROD_01", "review_text": "Shipping delays aside, this is decent.", "rating": 4, "date": "2023-11-05"},
    ]
    
    df_reviews = pd.DataFrame(reviews_data)
    
    # --- Generate Competitor Pricing Data ---
    pricing_data = []
    base_date = datetime(2023, 10, 1)
    
    # Simulate a 40-day timeframe
    for i in range(40):
        current_date = base_date + timedelta(days=i)
        
        seller_price = 100.0  # Constant seller price for this period
        
        # Competitor starts at 95, drops to 80 around day 20 (response to our complaints)
        if i < 20:
            comp_price = 95.0 + np.random.uniform(-1, 1)
        else:
            comp_price = 80.0 + np.random.uniform(-1, 1)
            
        pricing_data.append({
            "date": current_date.strftime("%Y-%m-%d"),
            "product_id": "PROD_01",
            "competitor_price": round(comp_price, 2),
            "seller_price": seller_price
        })
        
    df_pricing = pd.DataFrame(pricing_data)
    
    # Save to CSV
    df_reviews.to_csv("reviews.csv", index=False)
    df_pricing.to_csv("competitor_prices.csv", index=False)
    
    print("Mock datasets 'reviews.csv' and 'competitor_prices.csv' have been generated successfully.")

if __name__ == "__main__":
    simulate_data()
