# competitor_agent.py
import re
import json
from openai import OpenAI
from loguru import logger

def get_genuine_competitors(title, price):
    logger.info("🕵️‍♂️ Initiating Semantic Competitor Analysis via GLM-4.7...")
    
    # Fallback if the scraper somehow failed to get a title
    if not title or title == 'Unknown Product':
        logger.warning("No product title provided. Returning generic placeholders.")
        return [
            { "name": "Premium Market Alternative", "price": "N/A", "rating": "4.5 out of 5", "source": "Market AI" },
            { "name": "Budget Market Alternative", "price": "N/A", "rating": "4.0 out of 5", "source": "Market AI" }
        ]

    # Initialize NVIDIA GLM-4.7
    client = OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key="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"
    )

    # The Legendary Prompt: Strict, merciless rules for genuine competitors
    prompt = f"""
    Analyze the following e-commerce product:
    Title: {title}
    Price: {price}

    Your task is to identify exactly 3 GENUINE, DIRECT market competitors for this exact product.

    CRITICAL RULES:
    1. DIFFERENT BRAND: You MUST NOT suggest any products from the same brand as the original product. (e.g., If the product is an Apple iPhone, do not suggest another iPhone).
    2. NO ACCESSORIES: You MUST NOT suggest cases, covers, straps, chargers, books, or spare parts. Suggest the actual core hardware/product only.
    3. PRICE MATCH: Suggest competitors that compete in a similar price tier.

    Respond ONLY with a valid JSON array of objects. Do not write any markdown, do not write any introductory text, no thinking blocks.
    Format EXACTLY like this:
    [
        {{"name": "Competitor Full Name 1", "price": "₹...,...", "rating": "4.X out of 5", "source": "AI Market Intelligence"}},
        {{"name": "Competitor Full Name 2", "price": "₹...,...", "rating": "4.X out of 5", "source": "AI Market Intelligence"}},
        {{"name": "Competitor Full Name 3", "price": "₹...,...", "rating": "4.X out of 5", "source": "AI Market Intelligence"}}
    ]
    """

    try:
        logger.debug("Sending strict competitor constraints to GLM-4.7...")
        completion = client.chat.completions.create(
            model="z-ai/glm4.7",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,  # Very low temperature so it stays highly factual and strictly follows JSON formatting
            top_p=1,
            max_tokens=1000,
            # We turn off "thinking" here because we just need raw, clean JSON output
            extra_body={"chat_template_kwargs": {"enable_thinking": False}}, 
            stream=False
        )
        
        raw_response = completion.choices[0].message.content
        logger.debug(f"Raw LLM Competitor Response:\n{raw_response}")
        
        # Robust JSON Extraction: Find the array brackets even if the AI adds weird whitespace
        json_match = re.search(r'\[.*\]', raw_response, re.DOTALL)
        
        if json_match:
            competitors_list = json.loads(json_match.group(0))
            logger.success(f"✅ Successfully extracted {len(competitors_list)} GENUINE competitors!")
            return competitors_list
        else:
            raise ValueError("LLM response did not contain a valid JSON array.")

    except Exception as e:
        logger.error(f"❌ Failed to extract semantic competitors: {e}")
        # Fail gracefully without crashing the app
        return [
            { "name": "Direct Rival A", "price": "Similar to Target", "rating": "4.2 out of 5", "source": "Market Estimate" },
            { "name": "Direct Rival B", "price": "Similar to Target", "rating": "4.0 out of 5", "source": "Market Estimate" }
        ]