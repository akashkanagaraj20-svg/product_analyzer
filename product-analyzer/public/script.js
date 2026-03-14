/* ===========================
   INSIGHTCART - Client Script
   =========================== */

let selectedLanguage = 'English';

// ===========================
// PAGE NAVIGATION
// ===========================

function navigateToMain() {
    selectedLanguage = document.getElementById('language-select').value;
    document.getElementById('selected-lang-display').textContent = selectedLanguage;

    document.getElementById('welcome-page').classList.remove('active');
    document.getElementById('main-page').classList.add('active');
    window.scrollTo(0, 0);
}

function navigateToWelcome() {
    document.getElementById('main-page').classList.remove('active');
    document.getElementById('welcome-page').classList.add('active');
    resetUI();
}

function resetUI() {
    document.getElementById('results-section').classList.add('hidden');
    document.getElementById('progress-section').classList.add('hidden');
    document.getElementById('error-section').classList.add('hidden');

    document.getElementById('btn-generate-content').classList.remove('hidden');
    document.getElementById('loader-ring').classList.add('hidden');
    document.getElementById('generate-btn').disabled = false;
}

// ===========================
// CLIPBOARD PASTE
// ===========================

async function pasteFromClipboard() {
    try {
        const text = await navigator.clipboard.readText();
        document.getElementById('product-link').value = text;
    } catch (err) {
        console.warn('Clipboard access denied:', err);
    }
}

// ===========================
// PROGRESS TRACKING
// ===========================

function showProgress() {
    document.getElementById('progress-section').classList.remove('hidden');
    document.getElementById('results-section').classList.add('hidden');
    document.getElementById('error-section').classList.add('hidden');
}

function updateProgress(step, percent) {
    const steps = ['step-scraping', 'step-competitors', 'step-analysis'];

    steps.forEach((s, i) => {
        const el = document.getElementById(s);
        el.classList.remove('active', 'done');

        if (i < step) {
            el.classList.add('done');
        } else if (i === step) {
            el.classList.add('active');
        }
    });

    document.getElementById('progress-bar').style.width = percent + '%';
}

function hideProgress() {
    document.getElementById('progress-section').classList.add('hidden');
}

// ===========================
// ERROR HANDLING
// ===========================

function showError(message) {
    document.getElementById('error-section').classList.remove('hidden');
    document.getElementById('error-message').textContent = message;
    hideProgress();
}

function retryAnalysis() {
    document.getElementById('error-section').classList.add('hidden');
    generateAnalysis();
}

// ===========================
// NEW ANALYSIS
// ===========================

function resetAnalysis() {
    document.getElementById('results-section').classList.add('hidden');
    document.getElementById('product-link').value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ===========================
// MARKDOWN RENDERER (Lightweight)
// ===========================

function renderMarkdown(text) {
    if (!text) return '<p>No insights available.</p>';

    let html = text;

    // Escape HTML
    html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Headers
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');

    // Bold and italic
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Unordered lists
    html = html.replace(/^\* (.+)$/gm, '<li>$1</li>');
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

    // Fix multiple <ul> tags
    html = html.replace(/<\/ul>\s*<ul>/g, '');

    // Blockquotes
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

    // Line breaks (paragraphs)
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');

    // Wrap in paragraph
    if (!html.startsWith('<')) {
        html = '<p>' + html + '</p>';
    }

    return html;
}

// ===========================
// MAIN ANALYSIS FUNCTION
// ===========================

async function generateAnalysis() {
    const productLink = document.getElementById('product-link').value.trim();

    // Validation
    if (!productLink) {
        alert('Please paste a product link to analyze.');
        return;
    }

    // UI: loading state
    document.getElementById('btn-generate-content').classList.add('hidden');
    document.getElementById('loader-ring').classList.remove('hidden');
    document.getElementById('generate-btn').disabled = true;

    showProgress();
    updateProgress(0, 10);

    try {
        const response = await fetch('http://127.0.0.1:5000/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                productLink,
                language: selectedLanguage
            })
        });

        // Simulate progress
        updateProgress(0, 30);
        await sleep(500);
        updateProgress(1, 55);
        await sleep(500);
        updateProgress(2, 80);

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `Server error (${response.status})`);
        }

        const data = await response.json();

        updateProgress(2, 100);
        await sleep(400);

        // Populate results
        populateResults(data);

        // Show results
        hideProgress();
        document.getElementById('results-section').classList.remove('hidden');

        // Scroll to results
        document.getElementById('results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });

    } catch (error) {
        console.error('Analysis error:', error);
        showError(error.message || 'Something went wrong. Please check your API keys and try again.');
    } finally {
        document.getElementById('btn-generate-content').classList.remove('hidden');
        document.getElementById('loader-ring').classList.add('hidden');
        document.getElementById('generate-btn').disabled = false;
    }
}

// ===========================
// POPULATE RESULTS
// ===========================

function populateResults(data) {
    // Product Overview
    document.getElementById('res-title').textContent = data.product?.title || 'Unknown Product';
    document.getElementById('res-type').textContent = data.product?.type || 'N/A';
    document.getElementById('res-price').textContent = data.product?.priceINR || 'N/A';
    document.getElementById('res-rating').textContent = data.product?.rating || 'N/A';

    // Reviews
    const sentimentContainer = document.getElementById('sentiment-container');
    sentimentContainer.innerHTML = '';

    if (data.reviews?.sentiment) {
        const s = data.reviews.sentiment;
        if (s.positive > 0) {
            sentimentContainer.innerHTML += `<span class="sentiment-badge positive">👍 Positive: ${s.positive}%</span>`;
        }
        if (s.negative > 0) {
            sentimentContainer.innerHTML += `<span class="sentiment-badge negative">👎 Negative: ${s.negative}%</span>`;
        }
        if (s.neutral > 0) {
            sentimentContainer.innerHTML += `<span class="sentiment-badge neutral">😐 Neutral: ${s.neutral}%</span>`;
        }
    }

    const reviewsList = document.getElementById('reviews-list');
    reviewsList.innerHTML = '';

    if (data.reviews?.items && data.reviews.items.length > 0) {
        data.reviews.items.forEach(review => {
            const div = document.createElement('div');
            div.className = 'review-item' + (review.sentiment === 'negative' ? ' negative-review' : '');
            div.innerHTML = `<strong>${review.rating || ''}★</strong> ${review.text}`;
            reviewsList.appendChild(div);
        });
    } else {
        reviewsList.innerHTML = '<div class="review-item">No reviews extracted.</div>';
    }

    // Competitors
    const competitorGrid = document.getElementById('competitor-grid');
    competitorGrid.innerHTML = '';

    if (data.competitors && data.competitors.length > 0) {
        data.competitors.forEach(comp => {
            const div = document.createElement('div');
            div.className = 'competitor-item';
            div.innerHTML = `
                <div class="competitor-name">
                    <span class="material-icons-round">storefront</span>
                    ${comp.title || comp.name}
                </div>
                <div class="competitor-details">
                    <div class="competitor-detail">
                        <span class="label">Price</span>
                        <span class="value">${comp.price || 'N/A'}</span>
                    </div>
                    <div class="competitor-detail">
                        <span class="label">Rating</span>
                        <span class="value">${comp.rating || 'N/A'}</span>
                    </div>
                    <div class="competitor-detail">
                        <span class="label">Source</span>
                        <span class="value">${comp.source || 'Web'}</span>
                    </div>
                </div>
                ${comp.link ? `<a href="${comp.link}" target="_blank" class="competitor-link"><span class="material-icons-round">open_in_new</span> View Product</a>` : ''}
            `;
            competitorGrid.appendChild(div);
        });
    } else {
        competitorGrid.innerHTML = '<div class="competitor-item"><p>No competitors found.</p></div>';
    }

    // AI Insights
    const aiInsights = document.getElementById('ai-insights');
    aiInsights.innerHTML = renderMarkdown(data.aiStrategy || 'No AI insights generated.');
}

// ===========================
// UTILITY
// ===========================

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ===========================
// KEYBOARD SHORTCUTS
// ===========================

document.addEventListener('keydown', (e) => {
    // Enter on welcome page → start
    if (document.getElementById('welcome-page').classList.contains('active')) {
        if (e.key === 'Enter') {
            navigateToMain();
        }
    }
});
