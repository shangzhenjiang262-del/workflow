<template>
  <div class="page-wrap">
    <div class="section-inner">
      <div class="page-header">
        <h1>产品能力</h1>
        <p>免费版包含基础工作台模块；升级版增加预览台 AI 助手；专业版支持团队子账号协作</p>
      </div>

      <div class="products-grid">
        <el-card
          v-for="product in products"
          :key="product.name"
          class="product-card"
          :class="{ 'is-popular': product.popular }"
          shadow="hover"
        >
          <el-tag v-if="product.popular" type="warning" effect="dark" size="small" class="popular-tag">
            团队推荐
          </el-tag>
          <h2 class="product-name">{{ product.name }}</h2>
          <div class="product-price">
            <span class="price-amount">{{ product.price }}</span>
            <span class="price-unit">{{ product.unit }}</span>
          </div>
          <p class="product-desc">{{ product.desc }}</p>
          <el-divider />
          <ul class="product-features">
            <li v-for="feat in product.features" :key="feat">
              <el-icon color="#409eff"><Select /></el-icon>
              {{ feat }}
            </li>
          </ul>
          <NuxtLink v-if="product.link" :to="product.link" class="product-link">
            <el-button :type="product.popular ? 'primary' : 'default'" class="product-btn" round block>
              {{ product.cta }}
            </el-button>
          </NuxtLink>
          <a v-else :href="product.href" class="product-link">
            <el-button :type="product.popular ? 'primary' : 'default'" class="product-btn" round block>
              {{ product.cta }}
            </el-button>
          </a>
        </el-card>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '产品能力 — 产品经理 AI 工作台' })

const products = [
  {
    name: '免费版',
    price: '¥0',
    unit: '',
    desc: '1 个账号，注册即用，含基础工作台能力',
    popular: false,
    cta: '免费注册',
    link: '/register',
    features: [
      '需求文档与 PRD 协作',
      '需求池与原型预览',
      '知识库 / 竞品分析',
      'MCP 集成（Cursor）',
    ],
  },
  {
    name: '升级版',
    price: '申请开通',
    unit: '',
    desc: '免费版能力 + 预览台 AI 助手',
    popular: true,
    cta: '进入工作台申请',
    link: '/login?redirect=/upgrade',
    features: [
      '免费版的全部功能',
      '预览台「AI 助手」可用',
      '工作台一键提交申请',
      '运营审核后自动生效',
    ],
  },
  {
    name: '专业版',
    price: '联系开通',
    unit: '',
    desc: '1 主账号 + 最多 10 子账号，共享租户数据',
    popular: false,
    cta: '联系开通',
    href: 'mailto:support@pm-workbench.com',
    features: [
      '升级版的全部功能',
      '主账号管理子账号',
      '团队共享 prd / reference',
      '运营后台人工开通',
    ],
  },
]
</script>

<style scoped>
.page-wrap {
  padding: 64px 24px 80px;
}

.page-header {
  text-align: center;
  margin-bottom: 48px;
}

.page-header h1 {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 8px;
}

.page-header p {
  color: #6b7280;
}

.products-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
  max-width: 1100px;
  margin: 0 auto;
}

@media (max-width: 900px) {
  .products-grid {
    grid-template-columns: 1fr;
    max-width: 440px;
  }
}

.product-card {
  position: relative;
}

.product-card.is-popular {
  border-color: #409eff;
}

.popular-tag {
  position: absolute;
  top: 16px;
  right: 16px;
}

.product-name {
  font-size: 22px;
  margin: 0 0 12px;
}

.product-price {
  margin-bottom: 8px;
}

.price-amount {
  font-size: 28px;
  font-weight: 800;
}

.price-unit {
  font-size: 14px;
  color: #909399;
}

.product-desc {
  color: #606266;
  font-size: 14px;
  margin: 0;
}

.product-features {
  list-style: none;
  padding: 0;
  margin: 0 0 20px;
}

.product-features li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  margin-bottom: 8px;
}

.product-link {
  text-decoration: none;
  display: block;
}

.product-btn {
  width: 100%;
}

@media (max-width: 768px) {
  .products-grid {
    grid-template-columns: 1fr;
  }
}
</style>
