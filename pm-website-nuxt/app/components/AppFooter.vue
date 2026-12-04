<template>
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <!-- Brand -->
        <div>
          <div class="footer-brand-logo">
            <div class="footer-brand-icon">
              <svg width="18" height="18" fill="none" stroke="white" stroke-width="2" viewBox="0 0 24 24">
                <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/>
              </svg>
            </div>
            <div class="footer-brand-text">产品经理 <span>AI 工作台</span></div>
          </div>
          <p class="footer-brand-desc">面向产品经理与需求团队的 AI 原生协作平台，覆盖需求文档、需求池、竞品分析与原型预览。</p>
          <div class="footer-socials">
            <a href="#" class="footer-social" aria-label="微博">
              <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M23 3a10.9 10.9 0 01-3.14 1.53 4.48 4.48 0 00-7.86 3v1A10.66 10.66 0 013 4s-4 9 5 13a11.64 11.64 0 01-7 2c9 5 20 0 20-11.5a4.5 4.5 0 00-.08-.83A7.72 7.72 0 0023 3z"/></svg>
            </a>
            <a href="#" class="footer-social" aria-label="GitHub">
              <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22"/></svg>
            </a>
            <a href="#" class="footer-social" aria-label="LinkedIn">
              <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M16 8a6 6 0 016 6v7h-4v-7a2 2 0 00-2-2 2 2 0 00-2 2v7h-4v-7a6 6 0 016-6zM2 9h4v12H2z"/><circle cx="4" cy="4" r="2"/></svg>
            </a>
            <a href="#" class="footer-social" aria-label="邮件">
              <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            </a>
          </div>
        </div>

        <!-- Links -->
        <div class="footer-links-grid">
          <div>
            <div class="footer-links-title">产品</div>
            <ul class="footer-links-list">
              <li><NuxtLink to="/">功能特性</NuxtLink></li>
              <li><NuxtLink to="/pricing">定价方案</NuxtLink></li>
              <li><a href="#">需求文档</a></li>
              <li><a href="#">需求池</a></li>
              <li><NuxtLink to="/prototype-preview">原型预览台</NuxtLink></li>
            </ul>
          </div>
          <div>
            <div class="footer-links-title">资源</div>
            <ul class="footer-links-list">
              <li><NuxtLink to="/blog">博客</NuxtLink></li>
              <li><NuxtLink to="/faq">FAQ</NuxtLink></li>
              <li><a href="#">API 文档</a></li>
              <li><a href="#">帮助中心</a></li>
              <li><a href="#">视频教程</a></li>
            </ul>
          </div>
          <div>
            <div class="footer-links-title">公司</div>
            <ul class="footer-links-list">
              <li><NuxtLink to="/about">关于我们</NuxtLink></li>
              <li><a href="#">招聘</a></li>
              <li><a href="#">联系我们</a></li>
              <li><a href="#">合作伙伴</a></li>
              <li><a href="#">媒体资源</a></li>
            </ul>
          </div>
          <div>
            <div class="footer-links-title">法律</div>
            <ul class="footer-links-list">
              <li><a href="#">隐私政策</a></li>
              <li><a href="#">服务条款</a></li>
              <li><a href="#">Cookie 政策</a></li>
              <li><a href="#">数据处理协议</a></li>
            </ul>
          </div>
        </div>
      </div>

      <div class="footer-bottom">
        <span class="footer-copy">© {{ new Date().getFullYear() }} 产品经理 AI 工作台. All rights reserved.</span>
        <div class="footer-meta">
          <a href="#">隐私政策</a>
          <a href="#">服务条款</a>
          <a href="#">备案号 京ICP备XXXXXXXX号</a>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  background: var(--gray-900);
  border-top: 1px solid rgba(255,255,255,.06);
  padding: 72px 0 32px;
}
.footer-grid {
  display: grid; grid-template-columns: 280px 1fr; gap: 64px; margin-bottom: 56px;
}
.footer-brand-logo { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.footer-brand-icon {
  width: 34px; height: 34px;
  background: linear-gradient(135deg, var(--primary-600), #0ea5e9);
  border-radius: 10px; display: flex; align-items: center; justify-content: center;
}
.footer-brand-text { font-size: 20px; font-weight: 800; color: #fff; }
.footer-brand-text span { color: var(--primary-400); }
.footer-brand-desc { font-size: 14px; color: rgba(255,255,255,.4); line-height: 1.7; margin-bottom: 24px; }
.footer-socials { display: flex; gap: 10px; }
.footer-social {
  width: 36px; height: 36px; border-radius: 9px;
  background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.1);
  display: flex; align-items: center; justify-content: center;
  color: rgba(255,255,255,.4); transition: background .2s, color .2s;
}
.footer-social:hover { background: rgba(255,255,255,.14); color: #fff; }
.footer-links-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 32px; }
.footer-links-title { font-size: 13px; font-weight: 700; color: rgba(255,255,255,.8); margin-bottom: 16px; text-transform: uppercase; letter-spacing: .06em; }
.footer-links-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
.footer-links-list a { font-size: 14px; color: rgba(255,255,255,.4); transition: color .15s; }
.footer-links-list a:hover { color: rgba(255,255,255,.8); }
.footer-bottom { border-top: 1px solid rgba(255,255,255,.06); padding-top: 28px; display: flex; align-items: center; justify-content: space-between; }
.footer-copy { font-size: 13.5px; color: rgba(255,255,255,.3); }
.footer-meta { display: flex; gap: 20px; }
.footer-meta a { font-size: 13px; color: rgba(255,255,255,.25); transition: color .15s; }
.footer-meta a:hover { color: rgba(255,255,255,.55); }

@media (max-width: 1024px) {
  .footer-grid { grid-template-columns: 1fr; gap: 40px; }
  .footer-links-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 768px) {
  .footer-bottom { flex-direction: column; gap: 12px; align-items: flex-start; }
}
</style>
