<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import BlankLayout from '@/shared/layouts/BlankLayout.vue'
import DefaultLayout from '@/shared/layouts/DefaultLayout.vue'
import LegalDocumentModal from '@/shared/components/legal/LegalDocumentModal.vue'
import { useReviewsStore } from '@/shared/stores/reviews'

const route = useRoute()
const reviews = useReviewsStore()
// Review data is loaded from Backend after authentication.

// 첫 이동이 끝나기 전(세션 확인 중)에는 route.meta가 비어 있어 메인 레이아웃이 먼저 보이므로 아무것도 그리지 않는다.
const layout = computed(() => {
  if (!route.matched.length) return null
  return route.meta.layout === 'blank' ? BlankLayout : DefaultLayout
})
</script>

<template>
  <component :is="layout" v-if="layout">
    <RouterView />
  </component>
  <LegalDocumentModal />
</template>
