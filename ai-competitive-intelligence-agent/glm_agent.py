# glm_agent.py
from openai import OpenAI

def get_ai_strategy(scraped_data, competitors, category):
    # Initialize the client using your NVIDIA credentials
    client = OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key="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"
    )

    # The Legendary Prompt: Constrained, Template-Driven, No Meta-Text
    prompt = f"""
    You are an expert ecommerce strategist and product analyst.

    TARGET PRODUCT:
    - Category: {category}
    - Title: {scraped_data.get('title')}
    - Price: {scraped_data.get('price')}
    - Rating: {scraped_data.get('rating')}
    - Reviews: {scraped_data.get('reviews')}
    
    COMPETITOR DATA:
    {competitors}
    
    TASK:
    Based on the data above, generate a highly professional strategic analysis.
    
    CRITICAL CONSTRAINTS (DO NOT IGNORE):
    1. You MUST output EXACTLY 5 to 10 bullet points IN TOTAL across the entire response. Do not exceed 10 points.
    2. NO introductory greetings, NO concluding summaries, and NO meta-commentary.
    3. DO NOT output phrases like "Here is the analysis", "Final review against constraints", or "I have followed the rules".
    4. Start immediately with the first Markdown heading.

    EXPECTED FORMAT:
    ### 🟢 Strengths & Weaknesses
    * [Point 1...]
    * [Point 2...]

    ### 📊 Competitor Advantage
    * [Point 3...]
    * [Point 4...]

    ### 🚀 Actionable Strategy
    * [Point 5...]
    * [Point 6...]
    """

    try:
        completion = client.chat.completions.create(
            model="z-ai/glm4.7",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3, 
            top_p=1,
            max_tokens=16384,
            # Turned off the thinking process output for a cleaner, faster response!
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
            stream=True
        )

        full_content = ""

        # Loop through the stream and accumulate only the final text
        for chunk in completion:
            if not getattr(chunk, "choices", None) or len(chunk.choices) == 0:
                continue
            
            delta = getattr(chunk.choices[0], "delta", None)
            if delta is None:
                continue
                
            content = getattr(delta, "content", None)
            if content:
                full_content += content

        # Return ONLY the final, cleanly formatted markdown
        return full_content.strip()

    except Exception as e:
        print(f"GLM API Error: {e}")
        return f"Failed to generate insights via GLM-4.7. Error: {str(e)}"