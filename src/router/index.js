import { createRouter, createWebHistory } from "vue-router";
import { useAuthStore } from "@/stores/authStore";
import HomeView from "@/views/HomeView.vue";
import AdminGenericView from "@/views/AdminGenericView.vue";
import SessionGenericView from "@/views/SessionGenericView.vue";
import Sessions from "@/views/SessionsView.vue";
import SessionView from "@/views/SingleSessionView.vue";
import NotFoundView from '@/views/NotFoundView.vue'
import CharacterPageView from "@/views/CharacterPageView.vue";
import CharacterPageEditor from "@/views/CharacterPageEditor.vue";
import EnemyPageEditor from "@/views/EnemyPageEditor.vue";
import EntitiesPageEditor from "@/views/EntitiesPageEditor.vue";
import SessionPageEditor from "@/views/SessionPageEditor.vue";
import EffectsPageEditor from "@/views/EffectsPageEditor.vue";
import PerksPageEditor from "@/views/PerksPageEditor.vue";
import LogsPageEditor from "@/views/LogsPageEditor.vue";
import AdminFightEditor from "@/views/AdminFightEditor.vue";
import FightPageView from "@/views/FightPageView.vue";
import ColorSchemaTestView from "@/views/ColorSchemaTestView.vue";
import LorePageEditor from "@/views/LorePageEditor.vue";
import LorePageView from "@/views/LorePageView.vue";
import JournalPageEditor from "@/views/JournalPageEditor.vue";
import JournalPageView from "@/views/JournalPageView.vue";

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    scrollBehavior(to, from, savedPosition) {
        if (savedPosition) return savedPosition
        return { top: 0 }
    },
    routes: [
        // {
        //     path: '/',
        //     name: 'home',
        //     component: HomeView
        // },
        {
            path: '/',
            name: 'sessions',
            component: Sessions
        },
        {
            path: '/admin/:sessionId',
            name: 'admin',
            component: AdminGenericView,
            children:[
                {
                    path: '',
                    name: 'session_editor',
                    component: SessionPageEditor
                },
                {
                    path: 'characters',
                    name: 'characters_editor',
                    component: CharacterPageEditor
                },
                {
                    path: 'enemies',
                    name: 'enemies_editor',
                    component: EnemyPageEditor
                },
                {
                    path: 'entities',
                    name: 'entities_editor',
                    component: EntitiesPageEditor
                },
                {
                    path: 'effects',
                    name: 'effects_editor',
                    component: EffectsPageEditor
                },
                {
                    path: 'perks',
                    name: 'perks_editor',
                    component: PerksPageEditor
                },
                {
                    path: 'logs',
                    name: 'logs_editor',
                    component: LogsPageEditor
                },
                {
                    path: 'lore',
                    name: 'lore_editor',
                    component: LorePageEditor
                },
                {
                    path: 'journal',
                    name: 'journal_editor',
                    component: JournalPageEditor
                },
                {
                    path: 'fight',
                    name: 'fight_editor',
                    component: AdminFightEditor
                },
                {
                    path: 'fight/:fightId/live',
                    name: 'fight_live',
                    component: FightPageView
                }
            ]
        },
        {
            path: '/session/:sessionId',
            name: 'session',
            component: SessionGenericView,
            children: [
                {
                    path: '',
                    name: 'session_characters',
                    component: SessionView
                },
                {
                    path: 'character/:characterId',
                    name: 'session_character_view',
                    component: CharacterPageView
                },
                {
                    path: 'character/:characterId/fight',
                    name: 'session_character_fight',
                    component: FightPageView
                },
                {
                    path: 'lore',
                    name: 'session_lore',
                    component: LorePageView
                },
                {
                    path: 'journal',
                    name: 'session_journal',
                    component: JournalPageView
                }
            ]
        },
        {
            path: '/theme-test',
            name: 'theme_test',
            component: ColorSchemaTestView
        },
        {
            path: '/:catchAll(.*)',
            name: 'not-found',
            component: NotFoundView
        }
    ]
});

router.beforeEach((to) => {
    const sessionId = to.params.sessionId
    if (!sessionId) return true

    const requiredRole = to.path.startsWith('/admin/') ? 'admin'
        : to.path.startsWith('/session/') ? 'user'
        : null
    if (!requiredRole) return true

    if (!useAuthStore().hasRole(sessionId, requiredRole)) {
        return { path: '/' }
    }

    return true
})

export default router;