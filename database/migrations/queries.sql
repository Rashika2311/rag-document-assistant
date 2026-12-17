-- Handy queries for debugging and for showing cost control in interviews.
-- Run:  docker exec -it rag-db psql -U app -d rag

-- Usage and (hypothetical) cost per user per day
SELECT u.email, d.day, d.questions, d.uploads, d.cost_usd
FROM daily_usage d JOIN users u ON u.id = d.user_id
ORDER BY d.day DESC, d.cost_usd DESC;

-- Total questions across all users today (compare with globalDailyQuestions)
SELECT COALESCE(SUM(questions), 0) AS questions_today
FROM daily_usage WHERE day = CURRENT_DATE;

-- Answer quality: share of thumbs-down answers
SELECT COUNT(*) FILTER (WHERE feedback = -1) AS bad,
       COUNT(*) FILTER (WHERE feedback =  1) AS good,
       COUNT(*) FILTER (WHERE role = 'assistant') AS total_answers
FROM messages;

-- How often the app said "not found"
SELECT COUNT(*) AS not_found
FROM messages WHERE role = 'assistant' AND content LIKE 'I couldn''t find this%';

-- Documents and chunk counts
SELECT d.id, d.filename, d.status, d.page_count, COUNT(c.id) AS chunks
FROM documents d LEFT JOIN chunks c ON c.document_id = d.id
GROUP BY d.id ORDER BY d.id DESC;
