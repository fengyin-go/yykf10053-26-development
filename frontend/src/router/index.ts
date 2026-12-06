import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import KitHandoverView from '@/views/KitHandoverView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    {
      path: '/kit-handover',
      name: 'kit-handover',
      component: KitHandoverView,
      alias: ['/m/kit', '/mobile/kit-handover', '/kit-count', '/medkit/handover'],
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
