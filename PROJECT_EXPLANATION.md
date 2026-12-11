# Project explanation

Career Companion is a Jadavpur University B.E. Information Technology portfolio project. It extracts evidence from resumes and requirements from job descriptions, estimates compatibility, ranks demo and private jobs, and helps candidates improve their resumes or choose what to learn.

The original app matched a flat skill list using repeated JD keywords. The upgrade uses canonical aliases to establish evidence for named requirements and alternatives. TF-IDF measures shared vocabulary. MiniLM embeddings compare related tasks even when the passages use different words. The final result stores the criteria, evidence, applicable weights, model, and mode.

A JavaScript backend project may align with a Node.js responsibility. The skill still requires explicit Node.js evidence or a recognized alias before it is marked evidenced. The candidate sees both the related passage and the unresolved requirement. The private roadmap suggests how to build evidence. The employer-facing resume includes approved candidate text.

React and Vite run the workspace. Express and MongoDB handle access and persistence. A small FastAPI process runs local NLP. The fit estimate can use TF-IDF or canonical keywords when a local dependency is unavailable. Versioned synthetic cases measure extraction and ranking behavior within the limits of the fixture set.

See [architecture](docs/ARCHITECTURE.md), [methodology and evaluation](docs/SCORING_AND_EVALUATION.md), and [interview guide](INTERVIEW_GUIDE.md).
