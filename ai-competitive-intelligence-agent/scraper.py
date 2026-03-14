# scraper.py
import re
import requests
from urllib.parse import urlparse
from bs4 import BeautifulSoup
from loguru import logger
from tenacity import retry, stop_after_attempt, wait_exponential

# --- CONFIGURATION ---
# IMPORTANT: Keep an eye on your ScraperAPI dashboard to ensure you have enough API credits!
SCRAPERAPI_KEY = "5be4b8f5b32faf477318a8896a563a00"
MAX_REVIEWS = 15
PAGES_TO_SCRAPE = 2

# --- HELPER FUNCTIONS ---
def _clean(text):
    """Cleans up whitespace and newlines from scraped text."""
    if not text:
        return None
    return re.sub(r"\s+", " ", text).strip()

def _get_amazon_review_url(product_url, page):
    """Generates the pagination URL for Amazon reviews."""
    parsed = urlparse(product_url)
    # Extract ASIN (10 character alphanumeric ID)
    match = re.search(r"/dp/([A-Z0-9]{10})", parsed.path, flags=re.IGNORECASE)
    if not match:
        logger.warning(f"Could not extract ASIN from {product_url}. Pagination might fail.")
        return product_url
    
    asin = match.group(1).upper()
    # Amazon India domain based on your project requirements (₹)
    return f"https://www.amazon.in/product-reviews/{asin}?pageNumber={page}&reviewerType=all_reviews"

# --- NETWORK FETCHER WITH RETRIES ---
@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
def fetch_html_with_proxy(target_url):
    """Fetches HTML using ScraperAPI to bypass Amazon blocks."""
    logger.info(f"🌐 Routing through ScraperAPI: {target_url}")
    
    payload = {
        'api_key': SCRAPERAPI_KEY, 
        'url': target_url, 
        'premium': 'true',      # Uses residential proxies (best for Amazon)
        'country_code': 'in',   # Targets Indian IPs for localized pricing
        'render': 'false'       # Set to true only if JS rendering is strictly needed
    }
    
    try:
        response = requests.get('https://api.scraperapi.com', params=payload, timeout=50.0)
        
        if response.status_code == 404:
            logger.warning(f"404 Not Found: {target_url}")
            return ""
            
        response.raise_for_status()
        logger.success(f"✅ Successfully fetched HTML ({len(response.text)} bytes)")
        return response.text
        
    except requests.exceptions.RequestException as e:
        logger.error(f"❌ Network failure via ScraperAPI: {e}")
        raise # Triggers tenacity to retry

# --- MAIN SCRAPER PIPELINE ---
def scrape_amazon(product_url):
    logger.info("========== STARTING ULTIMATE SCRAPER PIPELINE ==========")
    
    # Default payload expected by app.py
    product_data = {
        'title': 'Unknown Product',
        'price': 'N/A',
        'rating': 'N/A',
        'reviews': []
    }
    
    # 1. Fetch Main Product Page
    try:
        main_html = fetch_html_with_proxy(product_url)
        # Dump HTML for debugging if needed
        with open("debug_amazon_page.html", "w", encoding="utf-8") as f:
            f.write(main_html)
    except Exception as e:
        logger.critical("Failed to fetch main product page after all retries. Aborting.")
        return product_data

    if not main_html:
        return product_data

    soup = BeautifulSoup(main_html, 'html.parser')

    # 2. Extract Product Details (Title, Price, Rating)
    logger.info("Extracting core product details...")
    
    # Title
    title_el = soup.find('span', id='productTitle')
    if title_el:
        product_data['title'] = _clean(title_el.get_text())
        logger.debug(f"Title: {product_data['title'][:40]}...")

    # Price (Try multiple common Amazon price classes)
    price_el = soup.find('span', class_='a-price-whole') or \
               soup.find('span', class_='a-color-price') or \
               soup.find('span', class_='a-price')
    if price_el:
        # Clean up the price, ensure it has the Rupee symbol
        raw_price = _clean(price_el.get_text())
        product_data['price'] = f"₹{raw_price.replace('₹', '').strip()}"
        logger.debug(f"Price: {product_data['price']}")

    # Rating
    rating_el = soup.find('span', class_='a-icon-alt')
    if rating_el:
        product_data['rating'] = _clean(rating_el.get_text())
        logger.debug(f"Rating: {product_data['rating']}")

    # 3. Extract Reviews (Main page + Pagination)
    logger.info("Starting Review Extraction...")
    
    urls_to_scrape = [product_url]
    urls_to_scrape.extend([_get_amazon_review_url(product_url, p) for p in range(1, PAGES_TO_SCRAPE + 1)])
    
    raw_reviews = []
    
    for current_url in urls_to_scrape:
        if len(raw_reviews) >= MAX_REVIEWS:
            logger.info(f"Hit max review limit ({MAX_REVIEWS}). Stopping pagination.")
            break
            
        logger.info(f"Scanning for reviews on: {current_url}")
        
        # Avoid refetching the main page
        page_html = main_html if current_url == product_url else ""
        
        if not page_html:
            try:
                page_html = fetch_html_with_proxy(current_url)
            except Exception:
                logger.warning(f"Skipping review page due to fetch error: {current_url}")
                continue
                
        page_soup = BeautifulSoup(page_html, 'html.parser')
        
        # Aggressive Review Selectors (from your async script)
        review_blocks = page_soup.select("[data-hook='review']")
        if not review_blocks:
            review_blocks = page_soup.select("div.review, div.a-section.celwidget")
            
        logger.debug(f"Found {len(review_blocks)} potential review blocks on page.")

        for block in review_blocks:
            title_el = block.select_one("[data-hook='review-title'] span:not(.a-icon-alt):last-child, [data-hook='review-title']")
            body_el = block.select_one("[data-hook='review-body'] span, .review-text-content span")
            
            body_text = _clean(body_el.get_text()) if body_el else None
            title_text = _clean(title_el.get_text()) if title_el else ""
            
            # Skip invalid or extremely short reviews
            if not body_text or len(body_text) < 5:
                continue

            # Clean up "5.0 out of 5 stars" from titles
            if title_text and "out of 5 stars" in title_text:
                title_text = title_text.split("out of 5 stars")[-1].strip()

            final_review_text = f"**{title_text}**: {body_text}" if title_text else body_text
            raw_reviews.append(final_review_text)

    # 4. Deduplicate and Finalize
    seen_reviews = set()
    unique_reviews = []
    for r in raw_reviews:
        if r not in seen_reviews:
            seen_reviews.add(r)
            unique_reviews.append(r)
            
    product_data['reviews'] = unique_reviews[:MAX_REVIEWS]
    
    if product_data['reviews']:
        logger.success(f"Extraction Complete: Secured {len(product_data['reviews'])} unique reviews.")
    else:
        logger.warning("Extraction Complete: 0 reviews found. Check debug_amazon_page.html.")

    logger.info("========== SCRAPE PIPELINE FINISHED ==========")
    return product_data