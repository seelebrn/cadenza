import { useWorkspaceUiStore, type AnalysisTab } from '../store/workspaceUiStore'
import { useT } from '../lib/i18n'
import { useFeatures, useMethod } from '../lib/methods'
import { useProjectStore } from '../store/projectStore'
import { useEffect } from 'react'

// The project and method Analysis last opened on (see below).
let lastOpened = ''
import RetrievalView from './RetrievalView'
import SearchView from './SearchView'
import ClustersView from './ClustersView'
import ComparisonView from './ComparisonView'
import CooccurrenceView from './CooccurrenceView'
import IpaWorkshopView from './IpaWorkshopView'
import AqaWorkspaceView from './AqaWorkspaceView'
import JournalView from './JournalView'
import FicheView from './FicheView'

const TABS: Array<{ id: AnalysisTab; en: string; fr: string }> = [
  { id: 'retrieval', en: 'Retrieval', fr: 'Extraits' },
  { id: 'search', en: 'Search', fr: 'Rechercher' },
  { id: 'categories', en: 'Clusters', fr: 'Clusters' },
  { id: 'compare', en: 'Compare cases', fr: 'Comparer les cas' },
  { id: 'ipa', en: 'IPA: PETs → GETs', fr: 'IPA : TEP → TEG' },
  { id: 'aqa', en: 'AQA: questions', fr: 'AQA : questions' },
  { id: 'cooccurrence', en: 'Co-occurrence', fr: 'Cooccurrences' },
  { id: 'journal', en: 'Journal', fr: 'Journal' },
  { id: 'fiches', en: 'Sheets', fr: 'Fiches' }
]

function AnalysisView(): JSX.Element {
  const chosenTab = useWorkspaceUiStore((s) => s.analysisTab)
  const setAnalysisTab = useWorkspaceUiStore((s) => s.setAnalysisTab)
  const t = useT()
  // Only the tabs the project's method uses, in its order.
  const features = useFeatures()
  const tabs = features.analysisTabs.map((id) => TABS.find((tab) => tab.id === id)!).filter(Boolean)
  // A project (or a method) just switched to opens on the method's own
  // first tab — the AQA workspace, say — rather than the last one used.
  const method = useMethod()
  const projectId = useProjectStore((s) => s.data?.id)
  const opened = `${projectId}:${method}`
  const firstTab = tabs[0].id
  useEffect(() => {
    if (lastOpened !== opened) {
      lastOpened = opened
      setAnalysisTab(firstTab)
    }
  }, [opened, firstTab, setAnalysisTab])
  const analysisTab = tabs.some((tab) => tab.id === chosenTab) ? chosenTab : firstTab

  return (
    <div className="flex h-full flex-col">
      <div className="flex border-b border-slate-200 bg-white">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`px-4 py-2 text-sm font-medium ${
              analysisTab === tab.id
                ? 'border-b-2 border-slate-900 text-slate-900'
                : 'text-slate-400 hover:text-slate-600'
            }`}
            onClick={() => setAnalysisTab(tab.id)}
          >
            {t(tab.en, tab.fr)}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-hidden">
        {analysisTab === 'retrieval' ? (
          <RetrievalView />
        ) : analysisTab === 'search' ? (
          <SearchView />
        ) : analysisTab === 'categories' ? (
          <ClustersView />
        ) : analysisTab === 'aqa' ? (
          <AqaWorkspaceView />
        ) : analysisTab === 'ipa' ? (
          <IpaWorkshopView />
        ) : analysisTab === 'cooccurrence' ? (
          <CooccurrenceView />
        ) : analysisTab === 'journal' ? (
          <JournalView />
        ) : analysisTab === 'fiches' ? (
          <FicheView />
        ) : (
          <ComparisonView />
        )}
      </div>
    </div>
  )
}

export default AnalysisView
