const SAMPLE_NOTES = {
  biology: `Cellular Respiration Overview:
Cellular respiration is the metabolic pathway cells use to convert biochemical energy from glucose into adenosine triphosphate (ATP), releasing carbon dioxide and water as byproducts.
1. Glycolysis occurs in the cytoplasm and does not require oxygen (anaerobic). One 6-carbon glucose molecule is split into two 3-carbon pyruvate molecules, producing a net gain of 2 ATP and 2 NADH.
2. Pyruvate Oxidation & Krebs Cycle (Citric Acid Cycle) take place in the mitochondrial matrix when oxygen is available. Each pyruvate is converted into Acetyl-CoA, releasing CO2. Across two turns of the Krebs cycle per glucose, cells generate 2 ATP, 6 NADH, and 2 FADH2.
3. Oxidative Phosphorylation (Electron Transport Chain & Chemiosmosis) occurs across the inner mitochondrial membrane. NADH and FADH2 donate high-energy electrons, pumping protons (H+) into the intermembrane space. Oxygen acts as the final electron acceptor, combining with electrons and protons to form water. ATP synthase uses the proton gradient to produce roughly 28 to 34 ATP molecules.`,

  cs: `Data Structures & Big-O Complexity:
Big-O notation describes the upper bound of an algorithm's time or space growth rate relative to input size n.
- Arrays offer O(1) random access by index, but inserting or deleting in the middle requires shifting elements, taking O(n) time.
- Singly Linked Lists allow O(1) insertion at the head, while searching for an arbitrary value requires O(n) traversal.
- Hash Tables provide average-case O(1) lookup, insertion, and deletion using a hash function, though hash collisions can degrade worst-case performance to O(n).
- Binary Search Trees (BST) maintain sorted order so left children are smaller and right children are larger than the parent. Balanced BSTs (such as AVL or Red-Black trees) guarantee O(log n) search, insertion, and deletion, whereas an unbalanced skewed tree degrades to O(n).
- Stacks follow LIFO (Last-In, First-Out) order used in function call stacks, while Queues follow FIFO (First-In, First-Out) order used in Breadth-First Search (BFS).`,

  history: `Origins of the Cold War (1945–1950):
After World War II, tensions escalated between the United States and the Soviet Union due to ideological rivalry between democratic capitalism and Marxist-Leninist communism, plus competing security goals in Europe.
- Yalta and Potsdam Conferences (1945): Allied leaders agreed to divide Germany into four occupation zones, but disagreed over Soviet influence and free elections in Eastern Europe.
- Containment & Truman Doctrine (1947): Proposed by George Kennan and adopted by President Harry Truman, containment aimed to prevent the spread of communism, starting with U.S. aid to Greece and Turkey.
- Marshall Plan (1948): A major U.S. economic recovery program providing over $13 billion to rebuild Western Europe and reduce the appeal of communist parties.
- Berlin Blockade & Airlift (1948–1949): After the USSR blocked land access to West Berlin, Western Allies airlifted food and fuel for nearly a year until the blockade was lifted.
- NATO (1949): Twelve Western nations formed the North Atlantic Treaty Organization as a collective defense alliance; the USSR later responded with the Warsaw Pact in 1955.`
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const state = {
  quiz: null,
  currentIndex: 0,
  answers: [],
  isLoading: false
};

const elements = {
  brandLink: document.getElementById('brand-link'),
  errorBanner: document.getElementById('error-banner'),
  errorMessage: document.getElementById('error-message'),
  dismissErrorBtn: document.getElementById('dismiss-error-btn'),
  setupView: document.getElementById('setup-view'),
  quizView: document.getElementById('quiz-view'),
  resultsView: document.getElementById('results-view'),
  quizForm: document.getElementById('quiz-form'),
  notesInput: document.getElementById('notes-input'),
  charCount: document.getElementById('char-count'),
  clearNotesBtn: document.getElementById('clear-notes-btn'),
  difficultySelect: document.getElementById('difficulty-select'),
  questionCountSelect: document.getElementById('question-count-select'),
  generateBtn: document.getElementById('generate-btn'),
  loadingState: document.getElementById('loading-state'),
  sampleButtons: document.querySelectorAll('.chip-btn[data-sample]'),
  quizTitle: document.getElementById('quiz-title'),
  quizDifficultyBadge: document.getElementById('quiz-difficulty-badge'),
  progressLabel: document.getElementById('progress-label'),
  progressTrack: document.getElementById('progress-track'),
  progressFill: document.getElementById('progress-fill'),
  questionText: document.getElementById('question-text'),
  optionsContainer: document.getElementById('options-container'),
  quizInlineError: document.getElementById('quiz-inline-error'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  submitBtn: document.getElementById('submit-btn'),
  scoreRing: document.getElementById('score-ring'),
  scorePercentage: document.getElementById('score-percentage'),
  scoreFraction: document.getElementById('score-fraction'),
  resultsDifficultyBadge: document.getElementById('results-difficulty-badge'),
  resultsFeedback: document.getElementById('results-feedback'),
  explanationsList: document.getElementById('explanations-list'),
  retryBtn: document.getElementById('retry-btn'),
  newQuizBtn: document.getElementById('new-quiz-btn')
};

function showError(message) {
  elements.errorMessage.textContent = message;
  elements.errorBanner.classList.remove('hidden');
  elements.errorBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideError() {
  elements.errorBanner.classList.add('hidden');
  elements.errorMessage.textContent = '';
}

function showView(viewName) {
  elements.setupView.classList.toggle('hidden', viewName !== 'setup');
  elements.quizView.classList.toggle('hidden', viewName !== 'quiz');
  elements.resultsView.classList.toggle('hidden', viewName !== 'results');
}

function updateCharCount() {
  const count = elements.notesInput.value.trim().length;
  elements.charCount.textContent = `${count.toLocaleString()} character${count === 1 ? '' : 's'}`;
}

function setLoading(loading) {
  state.isLoading = loading;
  elements.generateBtn.disabled = loading;
  elements.notesInput.disabled = loading;
  elements.difficultySelect.disabled = loading;
  elements.questionCountSelect.disabled = loading;
  elements.loadingState.classList.toggle('hidden', !loading);
}

function renderQuestion() {
  const { quiz, currentIndex, answers } = state;
  if (!quiz || !quiz.questions.length) {
    return;
  }

  const total = quiz.questions.length;
  const current = quiz.questions[currentIndex];
  const progressPercent = Math.round(((currentIndex + 1) / total) * 100);

  elements.quizTitle.textContent = quiz.quizTitle;
  elements.quizDifficultyBadge.textContent = quiz.difficulty;
  elements.progressLabel.textContent = `Question ${currentIndex + 1} of ${total}`;
  elements.progressTrack.setAttribute('aria-valuenow', String(progressPercent));
  elements.progressFill.style.width = `${progressPercent}%`;

  elements.questionText.textContent = `${currentIndex + 1}. ${current.question}`;
  elements.quizInlineError.classList.add('hidden');
  elements.quizInlineError.textContent = '';

  elements.optionsContainer.innerHTML = '';
  current.options.forEach((optionText, optionIndex) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'option-btn';
    if (answers[currentIndex] === optionIndex) {
      button.classList.add('selected');
    }
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(answers[currentIndex] === optionIndex));

    const letterSpan = document.createElement('span');
    letterSpan.className = 'option-letter';
    letterSpan.textContent = OPTION_LETTERS[optionIndex];

    const textSpan = document.createElement('span');
    textSpan.className = 'option-text';
    textSpan.textContent = optionText;

    button.appendChild(letterSpan);
    button.appendChild(textSpan);

    button.addEventListener('click', () => {
      state.answers[currentIndex] = optionIndex;
      elements.quizInlineError.classList.add('hidden');
      renderQuestion();
    });

    elements.optionsContainer.appendChild(button);
  });

  elements.prevBtn.classList.toggle('hidden', currentIndex === 0);
  const isLast = currentIndex === total - 1;
  elements.nextBtn.classList.toggle('hidden', isLast);
  elements.submitBtn.classList.toggle('hidden', !isLast);
}

function getScoreFeedback(percentage) {
  if (percentage === 100) {
    return 'Perfect score! You have mastered these study notes.';
  }
  if (percentage >= 80) {
    return 'Great job! You have a strong grasp of the material.';
  }
  if (percentage >= 60) {
    return 'Solid effort! Review the missed explanations below to sharpen your recall.';
  }
  return 'Good practice run! Read through the explanations and try again.';
}

function renderResults() {
  const { quiz, answers } = state;
  const total = quiz.questions.length;
  let score = 0;

  quiz.questions.forEach((q, idx) => {
    if (answers[idx] === q.correctIndex) {
      score += 1;
    }
  });

  const percentage = Math.round((score / total) * 100);
  elements.scorePercentage.textContent = `${percentage}%`;
  elements.scoreFraction.textContent = `${score} / ${total}`;
  elements.scoreRing.style.background = `conic-gradient(#38bdf8 0%, #8b5cf6 ${percentage}%, rgba(148, 163, 184, 0.2) ${percentage}%)`;
  elements.resultsDifficultyBadge.textContent = quiz.difficulty;
  elements.resultsFeedback.textContent = getScoreFeedback(percentage);

  elements.explanationsList.innerHTML = '';

  quiz.questions.forEach((q, idx) => {
    const selectedIndex = answers[idx];
    const isCorrect = selectedIndex === q.correctIndex;

    const card = document.createElement('article');
    card.className = `explanation-card ${isCorrect ? 'is-correct' : 'is-wrong'}`;

    const top = document.createElement('div');
    top.className = 'explanation-top';

    const num = document.createElement('span');
    num.className = 'explanation-num';
    num.textContent = `Question ${idx + 1}`;

    const pill = document.createElement('span');
    pill.className = `status-pill ${isCorrect ? 'correct' : 'wrong'}`;
    pill.textContent = isCorrect ? 'Correct' : 'Incorrect';

    top.appendChild(num);
    top.appendChild(pill);

    const qHeading = document.createElement('p');
    qHeading.className = 'explanation-question';
    qHeading.textContent = q.question;

    const yourAns = document.createElement('p');
    yourAns.className = 'answer-line';
    const yourLabel = document.createElement('strong');
    yourLabel.textContent = 'Your answer: ';
    yourAns.appendChild(yourLabel);
    yourAns.appendChild(
      document.createTextNode(
        selectedIndex !== null && selectedIndex !== undefined
          ? `${OPTION_LETTERS[selectedIndex]}. ${q.options[selectedIndex]}`
          : 'No answer selected'
      )
    );

    card.appendChild(top);
    card.appendChild(qHeading);
    card.appendChild(yourAns);

    if (!isCorrect) {
      const correctAns = document.createElement('p');
      correctAns.className = 'answer-line';
      const correctLabel = document.createElement('strong');
      correctLabel.textContent = 'Correct answer: ';
      correctAns.appendChild(correctLabel);
      correctAns.appendChild(
        document.createTextNode(`${OPTION_LETTERS[q.correctIndex]}. ${q.options[q.correctIndex]}`)
      );
      card.appendChild(correctAns);
    }

    const explanation = document.createElement('p');
    explanation.className = 'explanation-body';
    const expLabel = document.createElement('strong');
    expLabel.textContent = 'Explanation: ';
    explanation.appendChild(expLabel);
    explanation.appendChild(document.createTextNode(q.explanation));

    card.appendChild(explanation);
    elements.explanationsList.appendChild(card);
  });

  showView('results');
}

async function handleGenerateQuiz(event) {
  event.preventDefault();
  hideError();

  const notes = elements.notesInput.value.trim();
  const difficulty = elements.difficultySelect.value;
  const questionCount = Number(elements.questionCountSelect.value);

  if (notes.length < 30) {
    showError('Please paste at least 30 characters of study notes (or click a sample note above).');
    elements.notesInput.focus();
    return;
  }

  setLoading(true);
  try {
    const response = await fetch('/api/generate-quiz', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ notes, difficulty, questionCount })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Could not generate quiz. Please try again.');
    }

    if (!Array.isArray(data.questions) || data.questions.length === 0) {
      throw new Error('No questions were returned. Please try again.');
    }

    state.quiz = data;
    state.currentIndex = 0;
    state.answers = new Array(data.questions.length).fill(null);

    showView('quiz');
    renderQuestion();
  } catch (err) {
    showError(err.message || 'Something went wrong while contacting the server.');
  } finally {
    setLoading(false);
  }
}

function handleNextQuestion() {
  if (state.answers[state.currentIndex] === null) {
    elements.quizInlineError.textContent = 'Please choose an option before moving to the next question.';
    elements.quizInlineError.classList.remove('hidden');
    return;
  }

  if (state.currentIndex < state.quiz.questions.length - 1) {
    state.currentIndex += 1;
    renderQuestion();
  }
}

function handlePrevQuestion() {
  if (state.currentIndex > 0) {
    state.currentIndex -= 1;
    renderQuestion();
  }
}

function handleSubmitQuiz() {
  if (state.answers[state.currentIndex] === null) {
    elements.quizInlineError.textContent = 'Please choose an option before submitting your quiz.';
    elements.quizInlineError.classList.remove('hidden');
    return;
  }

  renderResults();
}

function handleRetryQuiz() {
  if (!state.quiz) {
    showView('setup');
    return;
  }

  state.currentIndex = 0;
  state.answers = new Array(state.quiz.questions.length).fill(null);
  showView('quiz');
  renderQuestion();
}

function handleBackToNotes() {
  hideError();
  showView('setup');
}

elements.notesInput.addEventListener('input', updateCharCount);

elements.clearNotesBtn.addEventListener('click', () => {
  elements.notesInput.value = '';
  updateCharCount();
  hideError();
  elements.notesInput.focus();
});

elements.sampleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.getAttribute('data-sample');
    if (key && SAMPLE_NOTES[key]) {
      elements.notesInput.value = SAMPLE_NOTES[key];
      updateCharCount();
      hideError();
    }
  });
});

elements.dismissErrorBtn.addEventListener('click', hideError);
elements.quizForm.addEventListener('submit', handleGenerateQuiz);
elements.nextBtn.addEventListener('click', handleNextQuestion);
elements.prevBtn.addEventListener('click', handlePrevQuestion);
elements.submitBtn.addEventListener('click', handleSubmitQuiz);
elements.retryBtn.addEventListener('click', handleRetryQuiz);
elements.newQuizBtn.addEventListener('click', handleBackToNotes);

elements.brandLink.addEventListener('click', (event) => {
  event.preventDefault();
  if (!state.isLoading) {
    handleBackToNotes();
  }
});

updateCharCount();
