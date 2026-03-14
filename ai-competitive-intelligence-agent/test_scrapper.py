# test_scraper.py
import sys
from loguru import logger
from scraper import scrape_amazon

# FORCE Loguru to print everything to the console, overriding any hidden Flask settings
logger.remove()
logger.add(sys.stdout, colorize=True, format="<green>{time:HH:mm:ss}</green> | <level>{level: <8}</level> | <cyan>{message}</cyan>", level="DEBUG")

if __name__ == "__main__":
    print("\n" + "="*50)
    print("🚀 INITIATING STANDALONE SCRAPER TEST")
    print("="*50 + "\n")
    
    # We will test it using a standard Amazon India link (a basic boAt smartwatch)
    test_url = "https://amzn.in/d/0g438YIZ" 
    
    # Run the scraper
    result = scrape_amazon(test_url)
    
    print("\n" + "="*50)
    print("🏁 FINAL EXTRACTED DATA DICTIONARY:")
    print("="*50)
    print(f"TITLE:   {result.get('title')}")
    print(f"PRICE:   {result.get('price')}")
    print(f"RATING:  {result.get('rating')}")
    print(f"REVIEWS: {len(result.get('reviews', []))} extracted")
    
    if result.get('reviews'):
        print("\n--- FIRST 2 REVIEWS PREVIEW ---")
        for i, rev in enumerate(result['reviews'][:2]):
            print(f"{i+1}. {rev}\n")