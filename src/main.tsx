import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight, ArrowUpRight, Check, CircleHelp, Copy, Database, Headphones,
  Plus, RotateCcw, ShieldCheck, Smartphone, Sparkles, Star, Truck,
} from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { apiUrl, askQuestion, checkHealth, connectionError } from './api'
import './styles.css'

const topics = [
  { title: 'Каталог товаров', question: 'Какие смартфоны представлены в магазине?', icon: Smartphone },
  { title: 'Доставка', question: 'При какой сумме заказа доставка бесплатная?', icon: Truck },
  { title: 'Гарантия', question: 'Какой срок гарантии на смартфоны?', icon: ShieldCheck },
  { title: 'Возврат', question: 'Как оформить возврат товара?', icon: RotateCcw },
  { title: 'Программа лояльности', question: 'Какие уровни программы лояльности существуют?', icon: Star },
  { title: 'Поддержка', question: 'Как связаться со службой поддержки?', icon: Headphones },
]

type Health = 'unconfigured' | 'checking' | 'online' | 'offline'
type Message = { role: 'user' | 'assistant'; text: string; time: number }

const healthLabels: Record<Health, string> = {
  unconfigured: 'Подключение не настроено',
  checking: 'Проверяем подключение…',
  online: 'База знаний подключена',
  offline: 'База знаний недоступна',
}
const storageKey = 'mobishop-dialog'
const formatTime = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' })

function readHistory(): Message[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter((item): item is Message =>
      item && ['user', 'assistant'].includes(item.role) && typeof item.text === 'string'
      && typeof item.time === 'number' && Number.isFinite(item.time) && Math.abs(item.time) <= 8.64e15,
    )
  } catch {
    return []
  }
}

function Sphere({ small = false }: { small?: boolean }) {
  return (
    <div className={small ? 'sphere-scene sphere-small' : 'sphere-scene'} aria-hidden="true">
      <div className="sphere-orbit" />
      <div className="sphere-orbit sphere-orbit-outer" />
      <div className="sphere-ground" />
      <div className="sphere">
        <div className="sphere-band sphere-band-top" />
        <div className="sphere-band sphere-band-bottom" />
        <div className="sphere-shine" />
      </div>
    </div>
  )
}

function Answer({ message }: { message: Message }) {
  const [copyState, setCopyState] = useState('')
  return (
    <div className="answer">
      <div className="markdown">
        <Markdown skipHtml remarkPlugins={[remarkGfm]} components={{
          img: ({ alt }) => alt ? <span>{alt}</span> : null,
          table: ({ children }) => <div className="table-scroll" tabIndex={0} role="region" aria-label="Таблица ответа"><table>{children}</table></div>,
        }}>{message.text}</Markdown>
      </div>
      <button className="copy-button" type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(message.text)
          setCopyState('Скопировано')
        } catch {
          setCopyState('Не удалось скопировать')
        }
      }}>
        {copyState === 'Скопировано' ? <Check size={15} /> : <Copy size={15} />}
        <span aria-live="polite">{copyState || 'Копировать ответ'}</span>
      </button>
    </div>
  )
}

function App() {
  const [health, setHealth] = useState<Health>(apiUrl ? 'checking' : 'unconfigured')
  const [messages, setMessages] = useState(readHistory)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [failedQuestion, setFailedQuestion] = useState('')
  const activeRequest = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const latestMessage = messages.at(-1)
  const retryQuestion = failedQuestion || (!pending && latestMessage?.role === 'user' ? latestMessage.text : '')
  const canSend = Boolean(apiUrl) && !pending

  useEffect(() => {
    if (!apiUrl) return
    let current: AbortController | null = null
    const refresh = async () => {
      if (current) return
      const controller = new AbortController()
      current = controller
      try {
        const ready = await checkHealth(controller.signal)
        if (!controller.signal.aborted) setHealth(ready ? 'online' : 'offline')
      } catch {
        if (!controller.signal.aborted) setHealth('offline')
      } finally {
        if (current === controller) current = null
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    return () => {
      current?.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages))
    } catch {
      // The current dialogue remains available in memory.
    }
  }, [messages])

  useEffect(() => {
    bottom.current?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'end',
    })
  }, [messages, pending, failedQuestion])

  useEffect(() => () => activeRequest.current?.abort(), [])

  async function send(question: string, retry = false) {
    const text = question.trim()
    if (!text || !apiUrl || activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setPending(true)
    setFailedQuestion('')
    if (!retry) {
      setMessages(previous => [...previous, { role: 'user', text, time: Date.now() }])
      setDraft('')
    }
    try {
      const answer = await askQuestion(text, controller.signal)
      if (!controller.signal.aborted) {
        setMessages(previous => [...previous, { role: 'assistant', text: answer, time: Date.now() }])
      }
    } catch {
      if (!controller.signal.aborted) setFailedQuestion(text)
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null
        setPending(false)
      }
    }
  }

  function clearDialogue() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setMessages([])
    setPending(false)
    setFailedQuestion('')
    setDraft('')
    input.current?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send(draft)
  }

  function onInputKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(draft)
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon"><Smartphone size={22} strokeWidth={1.6} /></div>
          <div>
            <h1>MobiShop <span>— Консультант для сотрудников</span></h1>
            <p>Корпоративный AI-ассистент</p>
          </div>
        </div>
        <div className={`status status-${health}`} role="status"><i />{healthLabels[health]}</div>
      </header>

      <aside className="sidebar" aria-label="Навигация консультанта">
        <button className="new-chat" type="button" onClick={clearDialogue}>
          <Plus size={18} /><span>Новый диалог</span>
        </button>
        <nav aria-label="Разделы базы знаний">
          <h2>База знаний</h2>
          {topics.map(({ title, question, icon: Icon }) => (
            <button type="button" className="nav-item" key={title} disabled={!canSend} onClick={() => void send(question)}>
              <Icon size={18} strokeWidth={1.6} /><span>{title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Database size={16} /><span>mobishop_kb</span>
        </div>
      </aside>

      <main className={messages.length ? 'main has-messages' : 'main'}>
        <div className="content">
          {messages.length === 0 ? (
            <section className="welcome" aria-labelledby="welcome-title">
              <Sphere />
              <h2 id="welcome-title">Чем могу помочь?</h2>
              <p>Ваш интеллектуальный помощник по базе знаний MobiShop</p>
              <div className="topics">
                {topics.map(({ title, question, icon: Icon }) => (
                  <button className="topic" type="button" key={title} disabled={!canSend} onClick={() => void send(question)}>
                    <div className="topic-top">
                      <span className="topic-icon"><Icon size={19} strokeWidth={1.7} /></span>
                      <ArrowUpRight className="topic-arrow" size={16} />
                    </div>
                    <strong>{title}</strong>
                    <span className="topic-question">{question}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <section className="conversation" aria-label="Текущий диалог">
              <div className="conversation-header">
                <h2>Текущий диалог</h2>
                <button className="clear-button" type="button" onClick={clearDialogue}>
                  <RotateCcw size={15} /> Очистить диалог
                </button>
              </div>
              <div role="log" aria-label="Сообщения" aria-relevant="additions">
                {messages.map((message, index) => (
                  <article className={`message message-${message.role}`} key={index}>
                    {message.role === 'assistant' && <span className="assistant-icon"><Sparkles size={17} /></span>}
                    <div className="message-body">
                      <div className="message-meta">
                        <span>{message.role === 'assistant' ? 'MobiShop AI' : 'Вы'}</span>
                        <time dateTime={new Date(message.time).toISOString()}>{formatTime.format(message.time)}</time>
                      </div>
                      {message.role === 'assistant' ? <Answer message={message} /> : <div className="user-text">{message.text}</div>}
                    </div>
                  </article>
                ))}
              </div>
              {pending && <div className="loading" role="status"><Sphere small />Ищу информацию в базе знаний…</div>}
              {retryQuestion && (
                <div className="error" role="alert">
                  <p>{failedQuestion ? connectionError : 'Ответ на последний вопрос не получен.'}</p>
                  <button type="button" disabled={!canSend} onClick={() => void send(retryQuestion, true)}>
                    <RotateCcw size={16} /> Повторить запрос
                  </button>
                </div>
              )}
              <div ref={bottom} />
            </section>
          )}
        </div>

        <div className="compose-area">
          <form className="composer" onSubmit={submit}>
            <span className="composer-icon"><Sparkles size={20} strokeWidth={1.6} /></span>
            <textarea ref={input} rows={1} value={draft} aria-label="Вопрос консультанту"
              placeholder="Задайте вопрос по документам компании..."
              onChange={event => setDraft(event.target.value)} onKeyDown={onInputKey} />
            <button className="send" type="submit" disabled={!canSend || !draft.trim()}>
              Задать вопрос <ArrowRight size={17} />
            </button>
          </form>
          <div className="compose-note">
            {health === 'unconfigured' ? <><CircleHelp size={13} /><span>Для отправки вопросов укажите адрес бэкенда в <code>VITE_API_URL</code>.</span></>
              : health === 'offline' ? <><CircleHelp size={13} /><span>{connectionError}</span></>
              : <><ShieldCheck size={13} /><span>Ответы основаны на документах компании MobiShop</span></>}
          </div>
        </div>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
