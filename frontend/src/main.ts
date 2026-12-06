import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import './styles/global.css'
import { getHandoverState, syncModuleMirrors } from './api/kit-handover-service'

// 启动即把出车交接剧本的车辆 / 实物清单 / 补料待办镜像同步到共享数据层，
// 使「车辆检查」「急救包清单」页面直接打开时也能看到 V42/V43、K42/K43 等事实。
syncModuleMirrors(getHandoverState())

const app = createApp(App)
app.use(router)
app.mount('#app')
