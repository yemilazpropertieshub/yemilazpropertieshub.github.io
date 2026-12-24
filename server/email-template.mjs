export const escapeEmailHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

// Table layout and inline styles keep the message readable in email clients.
export function brandedEmail({ title, category, name, brand = 'Yemilaz Properties', appearance = {}, paragraphs = [], highlight, action, note }) {
  const esc = escapeEmailHtml;
  const colour = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
  const primary = colour(appearance.brand_primary, '#20344f');
  const accent = colour(appearance.brand_accent, '#7553a0');
  const logo = /^https:\/\//i.test(appearance.brand_image_url || '') ? `<img src="${esc(appearance.brand_image_url)}" alt="" width="44" style="display:block;margin-bottom:12px;border:0">` : '';
  const paragraph = (value) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#33455e">${esc(value)}</p>`;
  const button = action && /^https:\/\//i.test(action.url) ? `<tr><td style="padding:4px 28px 22px"><a href="${esc(action.url)}" style="display:inline-block;background:${primary};color:#ffffff;text-decoration:none;border-radius:8px;padding:13px 20px;font-weight:bold;font-size:14px">${esc(action.label)}</a></td></tr>` : '';
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f6f5f3;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f3"><tr><td align="center" style="padding:24px 10px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e0dce8;border-radius:14px;overflow:hidden">
  <tr><td style="background:${primary};padding:26px 28px;border-bottom:4px solid ${accent}">
  ${logo}<div style="font-size:12px;letter-spacing:2px;color:#ffffff;font-weight:bold">${esc(brand)}</div>
  <h1 style="margin:14px 0 5px;font-size:25px;line-height:1.25;color:#ffffff">${esc(title)}</h1>
  <div style="font-size:12px;color:#dce4ef">${esc(category || 'Property management')}</div></td></tr>
  <tr><td style="padding:24px 28px 0">${paragraph(`Hello ${name || 'there'},`)}${paragraphs.map(paragraph).join('')}
  ${highlight ? `<div style="background:#f1eaf8;border-left:3px solid ${accent};padding:14px;margin:0 0 18px;color:#20344f;font-size:14px;line-height:1.6">${esc(highlight)}</div>` : ''}</td></tr>
  ${button}
  <tr><td style="padding:0 28px 24px">${note ? paragraph(note) : ''}<p style="margin:20px 0 0;color:#20344f;font-size:14px;font-weight:bold">${esc(brand)}</p></td></tr>
  <tr><td style="background:#f1eaf8;padding:14px 28px;color:#63458b;font-size:11px;line-height:1.5"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:8px;vertical-align:middle"><img src="https://yemilazproperties.com/yemilaz-properties-logo.png" width="32" height="32" alt="Yemilaz Properties" style="display:block;object-fit:contain;border:0"></td><td style="vertical-align:middle">Powered by <strong>Yemilaz Properties</strong></td></tr></table></td></tr>
  </table></td></tr></table></body></html>`;
}
