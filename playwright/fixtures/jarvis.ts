import { JarvisApi } from '../api/jarvis/JarvisApi'
import { JarvisPage } from '../pages/jarvis/JarvisPage'
import { test as base } from './comum'

type Fixtures = {
    jarvisPage: JarvisPage
    /** Com o usuário comum de teste, que não é do JARVIS. */
    jarvisApi: JarvisApi
}

export const test = base.extend<Fixtures>({
    jarvisPage: async ({ page }, use) => use(new JarvisPage(page)),
    jarvisApi: async ({ request }, use) => use(new JarvisApi(request)),
})
