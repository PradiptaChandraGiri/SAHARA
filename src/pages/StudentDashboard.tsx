import Today from '../components/Today'
import { useState, useEffect } from 'react'
import type { Page, CheckInData } from '../App'
import { useAuth } from '../context/AuthContext'
import { getResourcesForFactors, VettedResource } from '../data/resources'
import { API_BASE } from '../config'

interface StudentDashboardProps {
  onNavigate: (page: Page) => void
  lastCheckInData: CheckInData | null
}

export default function StudentDashboard({ onNavigate, lastCheckInData }: StudentDashboardProps) {
  const { user } = useAuth()
  const [latestAssessment, setLatestAssessment] = useState<any>(null)
  const [dbSuggestion, setDbSuggestion] = useState<Omit<VettedResource, 'category'> | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [retentionAlert, setRetentionAlert] = useState<string | null>(null)
  const [retentionDaysRemaining, setRetentionDaysRemaining] = useState<number | null>(null)

  useEffect(() => {
    const fetchLatest = async () => {
      setIsLoading(true)
      try {
        const savedToken = typeof window !== 'undefined' ? localStorage.getItem('sahara_token') : null
        const headers: Record<string, string> = { 'Accept': 'application/json' }
        if (savedToken) headers['Authorization'] = `Bearer ${savedToken}`

        const [res, retRes] = await Promise.all([
          fetch(`${API_BASE}/api/results/latest`, { credentials: 'include', headers }),
          fetch(`${API_BASE}/api/me/retention`, { credentials: 'include', headers }),
        ])

        if (retRes.ok) {
          const retData = await retRes.json()
          if (retData && retData.isExpiringSoon && retData.notificationAlert) {
            setRetentionAlert(retData.notificationAlert)
            setRetentionDaysRemaining(retData.daysRemainingUntilCleanup)
          }
        }

        if (res.ok) {
          const row = await res.json()
          if (row && row.id) {
            setLatestAssessment({
              id: row.id,
              riskLevel: row.risk_level,
              overall_wellbeing: Number(row.overall_wellbeing),
              anxiety_signal: Number(row.anxiety_signal),
              academic_strain: Number(row.academic_strain),
              timestamp: row.created_at,
              factors: row.contributing_factors?.map((f: string) => f.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())) || [],
            })

            // Fetch real curated video recommendation for the week
            const resRes = await fetch(`${API_BASE}/api/results/${row.id}/videos`, { credentials: 'include', headers })
            if (resRes.ok) {
              const videos = await resRes.json()
              if (Array.isArray(videos) && videos.length > 0) {
                const vid = videos[0]
                setDbSuggestion({
                  id: vid.videoId || 'sug_vid_1',
                  title: vid.title,
                  description: vid.reason || vid.description,
                  type: 'video',
                  link: vid.url,
                  tag: vid.channelTitle || 'Wellbeing Focus',
                  readTime: '5 min watch',
                })
              }
            }
          }
        } else if (res.status === 404) {
          setLatestAssessment(null)
        }
      } catch (err) {
        console.warn('Could not fetch student assessment history:', err)
      } finally {
        setIsLoading(false)
      }
    }

    if(user) fetchLatest()
    else setIsLoading(false)
  }, [user,lastCheckInData])

  const handleQuickExtend = async () => {
    try {
      const savedToken = typeof window !== 'undefined' ? localStorage.getItem('sahara_token') : null
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (savedToken) headers['Authorization'] = `Bearer ${savedToken}`

      await fetch(`${API_BASE}/api/me/retention/extend`, {
        method: 'POST',
        credentials: 'include',
        headers,
      })
      setRetentionAlert(null)
    } catch (e) {
      console.warn('Quick extend error:', e)
    }
  }

  const activeData = lastCheckInData || latestAssessment
  const hasCompletedCheckIn = !!activeData

  const checkInDate = activeData?.timestamp
    ? new Date(activeData.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Recent'

  const factors = activeData?.factors || []
  const weeklySuggestion = dbSuggestion || (factors.length ? getResourcesForFactors(factors, 1)[0] : null)
  return (
    <div className="today">
        {/* Scheduled Data Retention Notice */}
        {retentionAlert && (
          <div
            style={{
              background: 'var(--color-accent-subtle)',
              border: '1.5px solid var(--color-accent)',
              borderRadius: 12,
              padding: '12px 18px',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 18 }}>⏱️</span>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-primary)', fontWeight: 500 }}>
                {retentionAlert}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={handleQuickExtend}
                style={{
                  background: 'var(--color-primary)',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 6,
                  padding: '6px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Extend +30 Days
              </button>
              <button
                onClick={() => onNavigate('profile')}
                style={{
                  background: 'transparent',
                  color: 'var(--color-primary)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  padding: '6px 12px',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                View Retention Settings
              </button>
            </div>
          </div>
        )}

      <Today name={user?.name?.split(' ')[0]} account={user?.id} go={onNavigate}/>
      {hasCompletedCheckIn && <section className="support-list">
        <button onClick={()=>onNavigate('results')}>Your latest check-in <small>{checkInDate} · View report →</small></button>
        {weeklySuggestion && <a href={weeklySuggestion.link} target="_blank" rel="noreferrer">{weeklySuggestion.title}<small>{weeklySuggestion.description}</small></a>}
      </section>}
      <p>Need someone to talk to? <a href="tel:14416"><strong>Call 14416</strong></a> · Tele-MANAS, India</p>
    </div>
  )
}
