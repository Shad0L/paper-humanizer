export const EXTERNAL_LINKS = {
  github: 'https://github.com/Shad0L/paper-humanizer',
  docs: 'https://github.com/Shad0L/paper-humanizer#快速开始quick-start',
  corsProxyGuide:
    'https://github.com/Shad0L/paper-humanizer#解决跨域拦截3-步部署免费-cloudflare-worker-透明代理',
} as const

export type ExternalLinkKey = keyof typeof EXTERNAL_LINKS
