# app.py
import os
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS  # <--- NEW: Import CORS
from loguru import logger
from competitor_agent import get_genuine_competitors
from scraper import scrape_amazon
from glm_agent import get_ai_strategy

logger.add("debug.log", rotation="1 MB", retention="10 days", level="DEBUG")

frontend_folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'product-analyzer', 'public')
app = Flask(__name__, static_folder=frontend_folder)
CORS(app)  # <--- NEW: Allow your frontend to talk to Python!

@app.route('/')
def serve_index():
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/<path:filename>')
def serve_static(filename):
    return send_from_directory(app.static_folder, filename)

@app.route('/analyze', methods=['POST'])
def analyze_product():
    logger.info("🔥 CONNECTION SUCCESS: Received request at /analyze endpoint!")
    data = request.get_json()
    product_link = data.get('productLink')
    category = "E-Commerce Product" 

    if not product_link:
        logger.warning("Product link missing from frontend request.")
        return jsonify({'error': 'Product link is missing.'}), 400

    try:
        logger.info(f"Starting analysis for product: {product_link}")
        
        # 1. Scrape Amazon
        scraped_data = scrape_amazon(product_link)
        
        competitors = get_genuine_competitors(scraped_data.get('title'), scraped_data.get('price'))
    
        # 3. AI Strategy
        logger.info("Sending data to GLM-4.7 for strategy generation...")
        ai_strategy = get_ai_strategy(scraped_data, competitors, category)

        response = {
            "product": {
                "title": scraped_data.get('title', 'Unknown Product'),
                "priceINR": scraped_data.get('price', 'N/A'),
                "rating": scraped_data.get('rating', 'N/A'),
                "type": category
            },
            "reviews": {
                "sentiment": {"positive": 65, "negative": 15, "neutral": 20},
                "items": [
                    {"text": rev, "rating": "★", "sentiment": "neutral"} 
                    for rev in scraped_data.get('reviews', ['No reviews extracted.'])
                ]
            },
            "competitors": competitors,
            "aiStrategy": ai_strategy
        }

        logger.success("Successfully sending payload back to frontend!")
        return jsonify(response)

    except Exception as e:
        logger.error(f"Critical Server Error: {str(e)}")
        return jsonify({'error': f'Backend processing failed: {str(e)}'}), 500

if __name__ == '__main__':
    # <--- NEW: Changed port to 5000 to avoid Node.js conflict
    logger.info("Starting Python AI Backend on http://127.0.0.1:5000 ...")
    app.run(port=5000, debug=True)