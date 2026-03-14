const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ===========================
// HELPER: Currency → INR
// ===========================

const EXCHANGE_RATES = {
    'USD': 85.0,
    'EUR': 92.5,
    'GBP': 107.0,
    'JPY': 0.57,
    'CNY': 11.7,
    'AUD': 55.0,
    'CAD': 62.0,
    'SGD': 63.0,
    'AED': 23.1,
    'SAR': 22.6,
    'KWD': 276.0,
    'MYR': 19.0,
    'THB': 2.4,
    'KRW': 0.065,
    'BDT': 0.73,
    'LKR': 0.27,
    'NPR': 0.53,
    'PKR': 0.31,
};

function convertToINR(priceString) {
    if (!priceString || priceString === 'N/A') return 'N/A';

    // Already in INR
    if (priceString.includes('₹')) {
        const amount = priceString.replace(/[^\d.,]/g, '').replace(/,/g, '');
        const num = parseFloat(amount);
        if (!isNaN(num)) return '₹' + num.toLocaleString('en-IN');
        return priceString;
    }

    // Try to detect currency symbols
    const currencyMap = {
        '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY',
        'A$': 'AUD', 'C$': 'CAD', 'S$': 'SGD',
        'AED': 'AED', 'SAR': 'SAR', 'MYR': 'MYR'
    };

    let detectedCurrency = null;
    let amountStr = priceString;

    for (const [symbol, code] of Object.entries(currencyMap)) {
        if (priceString.includes(symbol)) {
            detectedCurrency = code;
            amountStr = priceString.replace(symbol, '');
            break;
        }
    }

    // Also check for currency codes
    for (const code of Object.keys(EXCHANGE_RATES)) {
        if (priceString.toUpperCase().includes(code)) {
            detectedCurrency = code;
            amountStr = priceString.toUpperCase().replace(code, '');
            break;
        }
    }

    const amount = parseFloat(amountStr.replace(/[^\d.]/g, ''));

    if (isNaN(amount)) return priceString;

    if (detectedCurrency && EXCHANGE_RATES[detectedCurrency]) {
        const inrAmount = amount * EXCHANGE_RATES[detectedCurrency];
        return '₹' + Math.round(inrAmount).toLocaleString('en-IN');
    }

    // If no currency detected, return as-is with ₹ prefix
    return '₹' + amount.toLocaleString('en-IN');
}

// ===========================
// HELPER: Scraper API Call
// ===========================

async function scrapeWithScraperAPI(url, scraperKey) {
    try {
        const apiUrl = `http://api.scraperapi.com?api_key=${scraperKey}&url=${encodeURIComponent(url)}&render=true`;
        console.log('[ScraperAPI] Fetching:', url);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 90000);

        const response = await fetch(apiUrl, { 
            signal: controller.signal,
            headers: {
                'Accept': 'text/html'
            }
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            console.error('[ScraperAPI] HTTP Error:', response.status);
            return null;
        }

        const html = await response.text();
        console.log('[ScraperAPI] Received HTML length:', html.length);
        return html;
    } catch (error) {
        console.error('[ScraperAPI] Error:', error.message);
        return null;
    }
}

// ===========================
// HELPER: Parse Amazon HTML
// ===========================

function parseAmazonHTML(html) {
    const result = {
        title: null,
        price: null,
        rating: null,
        reviews: [],
        productType: null
    };

    if (!html) return result;

    // Extract title
    const titleMatch = html.match(/<span[^>]*id="productTitle"[^>]*>([\s\S]*?)<\/span>/i);
    if (titleMatch) {
        result.title = titleMatch[1].replace(/<[^>]+>/g, '').trim();
    }

    // Extract price - try multiple selectors
    const pricePatterns = [
        /<span[^>]*class="[^"]*a-price-whole[^"]*"[^>]*>([\d,]+)/i,
        /<span[^>]*class="[^"]*a-offscreen[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
        /<span[^>]*id="priceblock_ourprice"[^>]*>([\s\S]*?)<\/span>/i,
        /<span[^>]*id="priceblock_dealprice"[^>]*>([\s\S]*?)<\/span>/i,
        /<span[^>]*class="[^"]*priceToPay[^"]*"[\s\S]*?<span[^>]*class="[^"]*a-offscreen[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    ];

    for (const pattern of pricePatterns) {
        const match = html.match(pattern);
        if (match) {
            result.price = match[1].replace(/<[^>]+>/g, '').trim();
            break;
        }
    }

    // Extract decimal part
    if (result.price) {
        const decimalMatch = html.match(/<span[^>]*class="[^"]*a-price-fraction[^"]*"[^>]*>(\d+)/i);
        if (decimalMatch && !result.price.includes('.')) {
            result.price = result.price + '.' + decimalMatch[1];
        }
    }

    // Extract rating
    const ratingMatch = html.match(/<span[^>]*class="[^"]*a-icon-alt[^"]*"[^>]*>([\d.]+)\s*out\s*of\s*[\d.]+\s*stars?/i);
    if (ratingMatch) {
        result.rating = ratingMatch[1] + ' out of 5 stars';
    }

    // Extract reviews
    const reviewPattern = /<span[^>]*data-hook="review-body"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/gi;
    let reviewMatch;
    let reviewCount = 0;
    while ((reviewMatch = reviewPattern.exec(html)) !== null && reviewCount < 8) {
        const reviewText = reviewMatch[1].replace(/<[^>]+>/g, '').trim();
        if (reviewText.length > 20) {
            result.reviews.push(reviewText);
            reviewCount++;
        }
    }

    // If no review-body found, try alternate patterns
    if (result.reviews.length === 0) {
        const altReviewPattern = /<div[^>]*class="[^"]*review-text-content[^"]*"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/gi;
        while ((reviewMatch = altReviewPattern.exec(html)) !== null && reviewCount < 8) {
            const reviewText = reviewMatch[1].replace(/<[^>]+>/g, '').trim();
            if (reviewText.length > 20) {
                result.reviews.push(reviewText);
                reviewCount++;
            }
        }
    }

    // Try to detect product type from breadcrumb
    const breadcrumbMatch = html.match(/<a[^>]*class="[^"]*a-link-normal\s*a-color-tertiary[^"]*"[^>]*>([\s\S]*?)<\/a>/gi);
    if (breadcrumbMatch && breadcrumbMatch.length > 0) {
        const categories = breadcrumbMatch.map(m => m.replace(/<[^>]+>/g, '').trim()).filter(c => c.length > 0);
        if (categories.length > 0) {
            result.productType = categories[categories.length - 1];
        }
    }

    return result;
}

// ===========================
// HELPER: Parse General HTML
// ===========================

function parseGeneralHTML(html) {
    const result = {
        title: null,
        price: null,
        rating: null,
        reviews: [],
        productType: null
    };

    if (!html) return result;

    // Try og:title
    const ogTitleMatch = html.match(/<meta[^>]*property="og:title"[^>]*content="([^"]*)"[^>]*>/i);
    if (ogTitleMatch) {
        result.title = ogTitleMatch[1].trim();
    } else {
        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        if (titleMatch) {
            result.title = titleMatch[1].replace(/<[^>]+>/g, '').trim();
        }
    }

    // Try to find price
    const pricePatterns = [
        /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{2})?)/gi,
        /(?:\$|usd)\s*([\d,]+(?:\.\d{2})?)/gi,
        /(?:€|eur)\s*([\d,]+(?:\.\d{2})?)/gi,
        /(?:£|gbp)\s*([\d,]+(?:\.\d{2})?)/gi,
        /"price"\s*:\s*"?([\d,.]+)"?/gi,
        /data-price="([\d,.]+)"/gi,
    ];

    for (const pattern of pricePatterns) {
        const match = pattern.exec(html);
        if (match) {
            result.price = match[0].replace(/<[^>]+>/g, '').trim();
            break;
        }
    }

    // Try og:type or schema type for product type
    const typeMatch = html.match(/<meta[^>]*property="og:type"[^>]*content="([^"]*)"[^>]*>/i);
    if (typeMatch) {
        result.productType = typeMatch[1];
    }

    return result;
}

// ===========================
// HELPER: Serper API for competitors
// ===========================

async function findCompetitors(productTitle, serperKey) {
    try {
        const query = `${productTitle} competitors similar products price India`;
        console.log('[Serper] Searching:', query);

        const response = await fetch('https://google.serper.dev/shopping', {
            method: 'POST',
            headers: {
                'X-API-KEY': serperKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: query,
                gl: 'in',
                hl: 'en',
                num: 10
            })
        });

        if (!response.ok) {
            console.error('[Serper] HTTP Error:', response.status);
            // Fallback to regular search
            return await findCompetitorsFallback(productTitle, serperKey);
        }

        const data = await response.json();
        console.log('[Serper] Shopping results:', data.shopping?.length || 0);

        const competitors = [];

        if (data.shopping && data.shopping.length > 0) {
            for (const item of data.shopping.slice(0, 8)) {
                competitors.push({
                    title: item.title || 'Unknown Product',
                    price: convertToINR(item.price || 'N/A'),
                    rating: item.rating ? `${item.rating}★` : 'N/A',
                    source: item.source || 'Web',
                    link: item.link || null,
                    imageUrl: item.imageUrl || null
                });
            }
        }

        // Also try organic search if shopping didn't return enough
        if (competitors.length < 3) {
            const fallbackComps = await findCompetitorsFallback(productTitle, serperKey);
            competitors.push(...fallbackComps);
        }

        return competitors.slice(0, 8);
    } catch (error) {
        console.error('[Serper] Error:', error.message);
        return [];
    }
}

async function findCompetitorsFallback(productTitle, serperKey) {
    try {
        const response = await fetch('https://google.serper.dev/search', {
            method: 'POST',
            headers: {
                'X-API-KEY': serperKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                q: `${productTitle} alternative products buy India price`,
                gl: 'in',
                hl: 'en',
                num: 10
            })
        });

        if (!response.ok) return [];

        const data = await response.json();
        const competitors = [];

        if (data.organic) {
            for (const item of data.organic.slice(0, 5)) {
                // Try to extract price from snippet
                const priceMatch = item.snippet?.match(/(?:₹|Rs\.?|INR)\s*([\d,]+)/i);
                competitors.push({
                    title: item.title || 'Unknown',
                    price: priceMatch ? convertToINR('₹' + priceMatch[1]) : 'N/A',
                    rating: 'N/A',
                    source: new URL(item.link).hostname.replace('www.', ''),
                    link: item.link
                });
            }
        }

        return competitors;
    } catch (error) {
        console.error('[Serper Fallback] Error:', error.message);
        return [];
    }
}

// ===========================
// HELPER: NVIDIA API Analysis
// ===========================

async function getAIInsights(productData, reviews, competitors, language, nvidiaKey) {
    console.log('[NVIDIA] ---- AI INSIGHTS START ----');
    console.log('[NVIDIA] Input data:');
    console.log('[NVIDIA]   Product title:', productData.title || 'MISSING');
    console.log('[NVIDIA]   Product type:', productData.productType || 'MISSING');
    console.log('[NVIDIA]   Product price:', productData.price || 'MISSING');
    console.log('[NVIDIA]   Product rating:', productData.rating || 'MISSING');
    console.log('[NVIDIA]   Reviews count:', reviews?.length || 0);
    console.log('[NVIDIA]   Competitors count:', competitors?.length || 0);
    console.log('[NVIDIA]   Language:', language);
    console.log('[NVIDIA]   API key present:', !!nvidiaKey, '| Key prefix:', nvidiaKey ? nvidiaKey.substring(0, 10) + '...' : 'NONE');

    try {
        const reviewsText = reviews.length > 0
            ? reviews.map((r, i) => `Review ${i + 1}: "${r}"`).join('\n')
            : 'No reviews available.';

        const competitorsText = competitors.length > 0
            ? competitors.map(c => `- ${c.title}: ${c.price} (Rating: ${c.rating}, Source: ${c.source})`).join('\n')
            : 'No competitor data available.';

        const prompt = `You are an expert e-commerce product analyst and market strategist.

Analyze the following product data and provide comprehensive insights.

**PRODUCT INFORMATION:**
- Product Name: ${productData.title || 'Unknown'}
- Product Type/Category: ${productData.productType || 'Not detected'}
- Price: ${productData.price || 'Unknown'}
- Rating: ${productData.rating || 'Not available'}

**CUSTOMER REVIEWS:**
${reviewsText}

**COMPETITOR PRODUCTS (from market search):**
${competitorsText}

Please provide your analysis in the following structured format:

### 📦 Product Type Analysis
Identify and elaborate on the product type/category. What market segment does this product fall into?

### 💰 Price Analysis
Analyze the pricing. How does it compare to competitors? Is it competitively priced for the Indian market? All prices should be discussed in Indian Rupees (₹).

### 🏪 Competitor Landscape
Analyze the competitive landscape. Who are the main competitors? What are their strengths and weaknesses compared to this product?

### ⭐ Review-Based Analysis
Based on the customer reviews, what are the key strengths and weaknesses? What do customers love and hate about this product? Include sentiment analysis.

### 🎯 Strategic Insights & Recommendations
Provide 5 actionable strategic recommendations for:
1. Product improvement suggestions
2. Pricing strategy
3. Marketing positioning
4. Competitive differentiation
5. Customer satisfaction improvements

${language !== 'English' ? `\n\n**IMPORTANT: Please provide the ENTIRE response in ${language} language.**` : ''}

Be specific, data-driven, and actionable in your analysis.`;

        console.log('[NVIDIA] Prompt constructed, length:', prompt.length, 'chars');

        const nvidiaUrl = "https://integrate.api.nvidia.com/v1/chat/completions";
        console.log(`[NVIDIA] POST ${nvidiaUrl} using model: z-ai/glm4.7`);

        const startTime = Date.now();
        const response = await fetch(nvidiaUrl, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${nvidiaKey}`,
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify({
                model: 'z-ai/glm4.7',
                messages: [
                    { role: 'user', content: prompt }
                ],
                temperature: 1,
                top_p: 1,
                max_tokens: 16384,
                stream: false
            })
        });
        const elapsed = Date.now() - startTime;

        console.log(`[NVIDIA] Response status: ${response.status} ${response.statusText} (${elapsed}ms)`);
        console.log(`[NVIDIA] Response headers content-type:`, response.headers.get('content-type'));

        const rawText = await response.text();
        console.log(`[NVIDIA] Raw response body length: ${rawText.length} chars`);

        let data;
        try {
            data = JSON.parse(rawText);
        } catch (parseErr) {
            console.error(`[NVIDIA] FAILED to parse JSON response:`, parseErr.message);
            console.error(`[NVIDIA] Raw body preview:`, rawText.substring(0, 500));
            throw new Error('Invalid JSON from NVIDIA API');
        }

        if (response.ok && data.choices && data.choices.length > 0) {
            const text = data.choices[0].message?.content || data.choices[0].delta?.content;
            console.log(`[NVIDIA] ✅ SUCCESS`);
            console.log(`[NVIDIA] Response text length: ${text?.length || 0} chars`);
            console.log(`[NVIDIA] Response preview: ${text?.substring(0, 100)}...`);
            console.log('[NVIDIA] ---- AI INSIGHTS END ----');
            return text || 'No insights generated.';
        } else {
            const errMsg = data.error?.message || 'Unknown error';
            console.warn(`[NVIDIA] ❌ Request failed:`);
            console.warn(`[NVIDIA]   Error message: ${errMsg}`);
            console.log('[NVIDIA] ---- AI INSIGHTS END (FAILED) ----');
            return `**AI Analysis Error**\n\nNVIDIA API Error: ${errMsg}`;
        }
    } catch (error) {
        console.error('[NVIDIA] ❌ FATAL ERROR in getAIInsights:');
        console.error('[NVIDIA]   Error:', error.message);
        console.error('[NVIDIA]   Stack:', error.stack?.split('\n').slice(0, 3).join(' | '));
        console.log('[NVIDIA] ---- AI INSIGHTS END (ERROR) ----');
        return `**AI Analysis Error**\n\nCould not connect to NVIDIA AI API: ${error.message}`;
    }
}

// ===========================
// HELPER: Simple Sentiment Analysis
// ===========================

function analyzeSentiment(reviews) {
    if (!reviews || reviews.length === 0) {
        return { positive: 0, negative: 0, neutral: 100, items: [] };
    }

    const positiveWords = ['great', 'excellent', 'amazing', 'love', 'perfect', 'awesome', 'best', 'good', 'fantastic', 'wonderful', 'superb', 'happy', 'satisfied', 'recommend', 'quality', 'premium', 'comfortable', 'durable', 'value', 'worth'];
    const negativeWords = ['bad', 'terrible', 'worst', 'hate', 'poor', 'awful', 'disappointed', 'waste', 'broken', 'defective', 'cheap', 'flimsy', 'useless', 'refund', 'return', 'damaged', 'issue', 'problem', 'complaint', 'horrible'];

    let positiveCount = 0;
    let negativeCount = 0;
    let neutralCount = 0;

    const items = reviews.map(review => {
        const lower = review.toLowerCase();
        const posScore = positiveWords.filter(w => lower.includes(w)).length;
        const negScore = negativeWords.filter(w => lower.includes(w)).length;

        let sentiment = 'neutral';
        if (posScore > negScore) {
            sentiment = 'positive';
            positiveCount++;
        } else if (negScore > posScore) {
            sentiment = 'negative';
            negativeCount++;
        } else {
            neutralCount++;
        }

        // Try to extract star rating from review text
        const ratingMatch = review.match(/(\d(?:\.\d)?)\s*(?:out\s*of\s*5|stars?|\/5)/i);
        const rating = ratingMatch ? ratingMatch[1] : null;

        return {
            text: review.length > 200 ? review.substring(0, 200) + '...' : review,
            sentiment,
            rating
        };
    });

    const total = reviews.length;
    return {
        positive: Math.round((positiveCount / total) * 100),
        negative: Math.round((negativeCount / total) * 100),
        neutral: Math.round((neutralCount / total) * 100),
        items
    };
}

// ===========================
// MAIN ENDPOINT: /analyze
// ===========================

async function expandShortUrl(url) {
    if (url.includes('amzn.in/d/') || url.includes('amzn.to/')) {
        try {
            console.log('[URL Expander] Expanding shortened URL:', url);
            const response = await fetch(url, {
                method: 'GET',
                redirect: 'manual',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                }
            });
            const location = response.headers.get('location');
            if (response.status >= 300 && response.status < 400 && location) {
                console.log('[URL Expander] Expanded to:', location);
                return location;
            }
        } catch (e) {
            console.error('[URL Expander] Failed to expand:', e.message);
        }
    }
    return url;
}

let analysisTimestamps = [];

app.post('/analyze', async (req, res) => {
    // Rate Limiting: max 2 requests per 60 seconds
    const now = Date.now();
    analysisTimestamps = analysisTimestamps.filter(timestamp => now - timestamp < 60000);
    
    if (analysisTimestamps.length >= 2) {
        console.warn('[Rate Limit] Refused request: more than 2 analysis requests in the last minute');
        return res.status(429).json({ error: 'Too many analysis requests. Please wait a minute and try again.' });
    }
    analysisTimestamps.push(now);

    let { productLink, language } = req.body;
    
    // Expand shortened urls before processing
    if (productLink) {
        console.log('[Init] Expanding URL if shortened...');
        productLink = await expandShortUrl(productLink);
        console.log('[Init] Final URL:', productLink);
    }

    const nvidiaKey = process.env.NVIDIA_API_KEY;
    const serperKey = process.env.SERPER_API_KEY;
    const scraperKey = process.env.SCRAPER_API_KEY;

    console.log('[Init] API Keys loaded:');
    console.log('[Init]   NVIDIA_API_KEY:', nvidiaKey ? 'SET (' + nvidiaKey.substring(0, 8) + '...)' : 'MISSING');
    console.log('[Init]   SERPER_API_KEY:', serperKey ? 'SET (' + serperKey.substring(0, 8) + '...)' : 'MISSING');
    console.log('[Init]   SCRAPER_API_KEY:', scraperKey ? 'SET (' + scraperKey.substring(0, 8) + '...)' : 'MISSING');

    // Validation
    if (!productLink) {
        console.error('[Validation] FAILED: No product link provided');
        return res.status(400).json({ error: 'Product link is required.' });
    }
    if (!nvidiaKey || !serperKey || !scraperKey || nvidiaKey.startsWith('your_')) {
        console.error('[Validation] FAILED: API keys not configured properly');
        return res.status(500).json({ error: 'Server API keys are not configured. Please set them in the .env file.' });
    }
    console.log('[Validation] All checks passed ✅');

    console.log('\n========================================');
    console.log('[ANALYSIS START]', new Date().toISOString());
    console.log('[URL]', productLink);
    console.log('[Language]', language);
    console.log('========================================\n');

    try {
        // ---- STEP 1: Get product details ----
        console.log('[Step 1] Getting product details...');

        let productData = {
            title: null,
            price: null,
            rating: null,
            reviews: [],
            productType: null
        };

        const isAmazon = productLink.includes('amazon.') || productLink.includes('amzn.in') || productLink.includes('amzn.to');

        // Extract ASIN and URL slug for search
        let asin = '';
        let urlSlug = '';
        if (isAmazon) {
            const asinMatch = productLink.match(/\/(?:dp|product)\/([A-Z0-9]{10})/i);
            asin = asinMatch ? asinMatch[1] : '';
            const slugMatch = productLink.match(/amazon\.[a-z.]+\/([^/]+)\/(?:dp|product)\//i);
            urlSlug = slugMatch ? slugMatch[1].replace(/-/g, ' ') : '';
        }

        // --- METHOD 1: Serper search for the exact product URL ---
        console.log('[Step 1a] Searching product via Serper (URL search)...');
        try {
            // Search using the actual URL to find Google's indexed version
            const urlSearchResponse = await fetch('https://google.serper.dev/search', {
                method: 'POST',
                headers: {
                    'X-API-KEY': serperKey,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    q: productLink,
                    gl: 'in',
                    hl: 'en',
                    num: 5
                })
            });

            if (urlSearchResponse.ok) {
                const urlSearchData = await urlSearchResponse.json();

                // Check organic results for the exact URL match
                if (urlSearchData.organic && urlSearchData.organic.length > 0) {
                    // Try to find a result matching our URL
                    let bestResult = urlSearchData.organic.find(r => r.link && r.link.includes(asin));
                    if (!bestResult) bestResult = urlSearchData.organic[0];

                    if (bestResult.title) {
                        // Clean Amazon title: remove "Amazon.in" suffix
                        productData.title = bestResult.title
                            .replace(/\s*[-:|]\s*Amazon\.\w+.*$/i, '')
                            .replace(/\s*[-:|]\s*Buy\s+.*$/i, '')
                            .replace(/\s*:\s*Amazon\.\w+\s*$/i, '')
                            .trim();
                    }

                    // Extract price from snippet
                    if (bestResult.snippet) {
                        const priceMatch = bestResult.snippet.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
                        if (priceMatch) {
                            productData.price = '₹' + priceMatch[1];
                        }
                    }

                    // Extract rating from snippet
                    if (bestResult.snippet) {
                        const ratingMatch = bestResult.snippet.match(/(\d+\.?\d*)\s*out of\s*5/i) ||
                                            bestResult.snippet.match(/(\d+\.?\d*)\s*\/\s*5/i) ||
                                            bestResult.snippet.match(/Rating:\s*(\d+\.?\d*)/i);
                        if (ratingMatch) {
                            productData.rating = ratingMatch[1] + ' out of 5 stars';
                        }
                    }

                    // Also check sitelinks for price info
                    if (bestResult.sitelinks) {
                        for (const link of bestResult.sitelinks) {
                            if (link.snippet) {
                                const priceMatch = link.snippet.match(/(?:₹|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/i);
                                if (priceMatch && !productData.price) {
                                    productData.price = '₹' + priceMatch[1];
                                }
                            }
                        }
                    }

                    console.log('[Step 1a] URL search found title:', productData.title);
                }

                // Check knowledge graph
                if (urlSearchData.knowledgeGraph) {
                    const kg = urlSearchData.knowledgeGraph;
                    if (!productData.title && kg.title) productData.title = kg.title;
                    if (!productData.price && kg.attributes?.Price) productData.price = kg.attributes.Price;
                    if (!productData.rating && kg.rating) productData.rating = kg.rating + ' out of 5 stars';
                    if (!productData.rating && kg.attributes?.Rating) productData.rating = kg.attributes.Rating;
                }
            }
        } catch (err) {
            console.error('[Step 1a] URL search error:', err.message);
        }

        // --- METHOD 2: Serper search with product name from URL slug ---
        if (!productData.title && urlSlug) {
            console.log('[Step 1b] Searching product via Serper (slug search)...');
            try {
                const slugResponse = await fetch('https://google.serper.dev/search', {
                    method: 'POST',
                    headers: {
                        'X-API-KEY': serperKey,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        q: `amazon.in ${urlSlug} ${asin}`,
                        gl: 'in',
                        hl: 'en',
                        num: 5
                    })
                });

                if (slugResponse.ok) {
                    const slugData = await slugResponse.json();
                    if (slugData.organic && slugData.organic.length > 0) {
                        const topResult = slugData.organic[0];
                        if (!productData.title && topResult.title) {
                            productData.title = topResult.title
                                .replace(/\s*[-:|]\s*Amazon\.\w+.*$/i, '')
                                .trim();
                        }
                    }
                }
            } catch (err) {
                console.error('[Step 1b] Slug search error:', err.message);
            }
        }

        // --- METHOD 3: Serper Shopping for accurate price and rating ---
        console.log('[Step 1c] Getting price from Serper Shopping...');
        try {
            const shopQuery = productData.title || urlSlug || asin;
            const shopResponse = await fetch('https://google.serper.dev/shopping', {
                method: 'POST',
                headers: {
                    'X-API-KEY': serperKey,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    q: shopQuery,
                    gl: 'in',
                    hl: 'en',
                    num: 5
                })
            });

            if (shopResponse.ok) {
                const shopData = await shopResponse.json();
                if (shopData.shopping && shopData.shopping.length > 0) {
                    // Find the best matching shopping result
                    let bestShop = shopData.shopping[0];

                    // Try to find one that matches our product more closely
                    if (productData.title) {
                        const titleLower = productData.title.toLowerCase();
                        const matchingShop = shopData.shopping.find(s => {
                            const shopTitle = (s.title || '').toLowerCase();
                            // Check if key words from our title appear in the shop title
                            const titleWords = titleLower.split(/\s+/).filter(w => w.length > 3);
                            const matchCount = titleWords.filter(w => shopTitle.includes(w)).length;
                            return matchCount >= Math.min(3, titleWords.length * 0.5);
                        });
                        if (matchingShop) bestShop = matchingShop;
                    }

                    if (!productData.price && bestShop.price) {
                        productData.price = bestShop.price;
                    }
                    if (!productData.rating && bestShop.rating) {
                        productData.rating = bestShop.rating + ' out of 5 stars';
                    }
                    if (!productData.title && bestShop.title) {
                        productData.title = bestShop.title;
                    }

                    console.log('[Step 1c] Shopping found:', bestShop.title, bestShop.price, bestShop.rating);
                }
            }
        } catch (err) {
            console.error('[Step 1c] Shopping search error:', err.message);
        }

        // --- METHOD 4: Scraper API as final fallback ---
        if (!productData.title) {
            console.log('[Step 1d] Trying Scraper API as fallback...');
            const html = await scrapeWithScraperAPI(productLink, scraperKey);
            if (html) {
                const scraped = isAmazon ? parseAmazonHTML(html) : parseGeneralHTML(html);
                if (scraped.title) productData.title = scraped.title;
                if (scraped.price && !productData.price) productData.price = scraped.price;
                if (scraped.rating && !productData.rating) productData.rating = scraped.rating;
                if (scraped.reviews && scraped.reviews.length > 0) productData.reviews = scraped.reviews;
                if (scraped.productType) productData.productType = scraped.productType;
            }
        }

        // --- Detect product type from title ---
        if (!productData.productType && productData.title) {
            // Try to extract meaningful product type
            const title = productData.title;
            const typePatterns = [
                /\b(headphones?|earbuds?|earphones?|TWS|wireless earbuds?)\b/i,
                /\b(smartphone?|mobile phone?|phone)\b/i,
                /\b(laptop|notebook)\b/i,
                /\b(smartwatch|watch|fitness band)\b/i,
                /\b(speaker|soundbar|bluetooth speaker)\b/i,
                /\b(camera|DSLR|mirrorless)\b/i,
                /\b(tablet|iPad)\b/i,
                /\b(keyboard|mouse|gaming)\b/i,
                /\b(charger|power bank|adapter)\b/i,
                /\b(iron|mixer|grinder|blender|chopper)\b/i,
                /\b(bag|backpack|tote|duffel)\b/i,
                /\b(tv|television|monitor|display)\b/i,
            ];

            for (const pattern of typePatterns) {
                const match = title.match(pattern);
                if (match) {
                    productData.productType = match[0].charAt(0).toUpperCase() + match[0].slice(1);
                    break;
                }
            }

            // Fallback: use first part of title
            if (!productData.productType) {
                productData.productType = title.split(/[,\-|]/)[0].trim();
            }
        }

        // Convert price to INR
        if (productData.price) {
            productData.priceINR = convertToINR(productData.price);
        } else {
            productData.priceINR = 'N/A';
        }

        console.log('[Step 1 Complete] Title:', productData.title);
        console.log('[Step 1 Complete] Price:', productData.price, '→ INR:', productData.priceINR);
        console.log('[Step 1 Complete] Rating:', productData.rating);
        console.log('[Step 1 Complete] Type:', productData.productType);

        // ---- STEP 2: Find competitors via Serper ----
        console.log('\n[Step 2] Finding competitors...');
        const searchTitle = productData.title || productLink;
        const competitors = await findCompetitors(searchTitle, serperKey);
        console.log('[Step 2 Complete] Competitors found:', competitors.length);

        // ---- STEP 3: Review Sentiment Analysis ----
        console.log('\n[Step 3] Analyzing reviews...');
        const reviewAnalysis = analyzeSentiment(productData.reviews);
        console.log('[Step 3 Complete] Reviews analyzed:', productData.reviews.length);

        // ---- STEP 4: AI Strategy via NVIDIA API ----
        console.log('\n[Step 4] Generating AI insights via NVIDIA API...');
        console.log('[Step 4] Passing data to NVIDIA:');
        console.log('[Step 4]   Product title:', productData.title);
        console.log('[Step 4]   Price INR:', productData.priceINR);
        console.log('[Step 4]   Reviews:', productData.reviews?.length || 0);
        console.log('[Step 4]   Competitors:', competitors?.length || 0);
        const aiStrategy = await getAIInsights(
            { ...productData, price: productData.priceINR },
            productData.reviews,
            competitors,
            language || 'English',
            nvidiaKey
        );
        console.log('[Step 4 Complete] AI insights generated, length:', aiStrategy?.length || 0);

        // ---- RESPONSE ----
        console.log('\n[ANALYSIS COMPLETE] Sending response\n');

        res.json({
            product: {
                title: productData.title || 'Could not extract product title',
                type: productData.productType || 'Not detected',
                priceOriginal: productData.price,
                priceINR: productData.priceINR,
                rating: productData.rating || 'Not available'
            },
            reviews: reviewAnalysis,
            competitors,
            aiStrategy
        });

    } catch (error) {
        console.error('[ANALYSIS ERROR]', error);
        res.status(500).json({ error: 'Analysis failed: ' + error.message });
    }
});

// ===========================
// HEALTH CHECK
// ===========================

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'Insightcart', timestamp: new Date().toISOString() });
});

// ===========================
// START SERVER
// ===========================

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
    console.log(`\n🛒 Insightcart Server running at http://localhost:${PORT}\n`);
});

// Prevent long-running requests (due to Scraper or Gemini fallbacks) from dropping the connection
server.setTimeout(300000); // 5 minutes
server.keepAliveTimeout = 300000; 

// Catch unhandled errors so the server doesn't crash silently
process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION]', err);
});
process.on('unhandledRejection', (reason, promise) => {
    console.error('[UNHANDLED REJECTION]', reason);
});
