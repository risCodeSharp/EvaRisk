import { useEffect, useState } from 'react'
import { apiFetch } from '../lib/api'

function Home() {
    const [serverStatus, setServerStatus] = useState('Connecting...')
    const [error, setError] = useState('')

    useEffect(() => {
        async function checkServer() {
            try {
                const data = await apiFetch('/api/health')

                if (data.status === 'ok') {
                    setServerStatus('Server connected')
                } else {
                    setServerStatus('Server disconnected')
                }
            } catch (err) {
                setServerStatus('Server disconnected')
                setError('Cannot connect to backend')
            }
        }

        checkServer()
    }, [])

    return (
        <main className="min-h-screen bg-background p-10">
            <h1 className="text-4xl font-bold text-primary">
                AI Startup Analyzer
            </h1>

            <p className="mt-4 text-gray-600">
                Discover, evaluate and analyze your startup ideas.
            </p>

            <div className="mt-8">
                <p className="font-semibold">
                    Backend status:
                </p>

                <p className="mt-2 text-primary font-bold">
                    {serverStatus}
                </p>

                {error && (
                    <p className="mt-2 text-red-500">
                        {error}
                    </p>
                )}
            </div>
        </main>
    )
}

export default Home