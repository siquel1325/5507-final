export function parseCount(s) {
  const m = String(s || '').replaceAll(',', '').match(/([\d.]+)\s*(万|千|[wWkK])?/);
  return m ? Number(m[1]) * ({ 万: 10000, 千: 1000, w: 10000, W: 10000, k: 1000, K: 1000 }[m[2]] || 1) : null;
}

export async function readDetail(tab) {
  return await tab.playwright.evaluate(() => {
    const n = document.getElementById('noteContainer');
    if (!n) return { status: 'unavailable', page_text: document.body.innerText.slice(-1800), url: location.href };
    return {
      status: 'loaded', url: location.href, type: n.getAttribute('data-type'),
      title: n.querySelector('#detail-title')?.textContent || '',
      body_raw: n.querySelector('#detail-desc')?.textContent || '',
      tags: Array.from(n.querySelectorAll('#detail-desc a.tag')).map(a => a.textContent),
      published_raw: n.querySelector('.note-content .date')?.textContent || '',
      author_name: n.querySelector('.author-wrapper .username')?.textContent || '',
      author_url: n.querySelector('.author-wrapper a.name')?.href || '',
      image_urls: [...new Set(Array.from(n.querySelectorAll('.media-container img')).map(i => i.src))],
      image_fraction: n.querySelector('.fraction')?.textContent || '',
      likes_raw: n.querySelector('.engage-bar .like-wrapper .count')?.textContent || '',
      collects_raw: n.querySelector('.engage-bar .collect-wrapper .count')?.textContent || '',
      comments_raw: n.querySelector('.engage-bar .chat-wrapper .count')?.textContent || '',
      shares_raw: n.querySelector('.engage-bar .share-wrapper .count')?.textContent || '',
      comments: Array.from(n.querySelectorAll('.comment-item')).map(c => ({
        comment_id: c.id.replace('comment-', ''),
        parent_comment_id: c.classList.contains('comment-item-sub') ? c.closest('.parent-comment')?.querySelector('.comment-item')?.id.replace('comment-', '') || '' : '',
        text: c.querySelector('.content')?.textContent || '',
        likes_raw: c.querySelector('.like .count')?.textContent || '',
        date_raw: c.querySelector('.date')?.textContent || '',
        is_reply: c.classList.contains('comment-item-sub')
      }))
    };
  });
}

export async function captureCards(tab) {
  return await tab.playwright.evaluate(() => ({
    url: location.href, page_text: document.body.innerText.slice(-1000),
    cards: Array.from(document.querySelectorAll('a.cover[href*="/search_result/"]')).map((a, i) => ({
      note_id: a.getAttribute('href').match(/search_result\/([^?]+)/)?.[1],
      source_url: a.href, title: a.parentElement.querySelector('.title')?.textContent || '',
      author_name: a.parentElement.querySelector('.name')?.textContent || '',
      author_url: a.parentElement.querySelector('a.author')?.href || '',
      published_display: a.parentElement.querySelector('.time')?.textContent || '',
      likes_raw: a.parentElement.querySelector('.count')?.textContent || '',
      cover_url: a.querySelector('img')?.src || '', position: i + 1
    }))
  }));
}
