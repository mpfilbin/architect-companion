<script lang="ts">
  import { ADM_GUIDE, ADM_PHASES } from "../../domain/adm";
  import { ADM_RISK_WORK, CLASSIFICATIONS, EFFECTS, FREQUENCIES, PROCESS_STEPS, RISK_TIPS } from "../../domain/risks";
  import AdmCycle from "../components/AdmCycle.svelte";
  import ProcessLoop from "./ProcessLoop.svelte";
</script>

<div class="ac-process-overview">
  <p class="ac-muted">
    The TOGAF risk technique rates each risk twice: once as it stands, the initial risk, and again with the planned mitigation in place, the
    residual risk. Each rating combines how bad the effect would be with how often it is expected, and the result decides whether the risk is
    acceptable.
  </p>
  <p class="ac-muted">
    It is a loop, not a checklist. Risks stay in the register, and on the heat map, until they are closed, and new ones keep arriving as the
    architecture work goes on.
  </p>
</div>
<ProcessLoop />

<details class="ac-process-section" open>
  <summary>The six steps</summary>
  <ol class="ac-process">
    {#each PROCESS_STEPS as step (step.title)}
      <li>
        <strong>{step.title}</strong>
        <div class="ac-muted">{step.body}</div>
        <ul class="ac-process-questions">
          {#each step.questions as question (question)}<li>{question}</li>{/each}
        </ul>
        <div class="ac-hint ac-process-in-app">In this app: {step.inApp}</div>
      </li>
    {/each}
  </ol>
</details>

<details class="ac-process-section">
  <summary>Rating scales</summary>
  <p class="ac-muted">Rate the initial and the residual risk on the same two scales.</p>
  {#each [{ caption: "Effect", levels: EFFECTS }, { caption: "Frequency", levels: FREQUENCIES }] as scale (scale.caption)}
    <table class="ac-process-scale">
      <caption>{scale.caption}</caption>
      <tbody>
        {#each scale.levels as level (level.id)}<tr><th scope="row">{level.label}</th><td>{level.detail}</td></tr>{/each}
      </tbody>
    </table>
  {/each}
</details>

<details class="ac-process-section">
  <summary>How a rating becomes a class</summary>
  <p class="ac-muted">Catastrophic, Critical, Marginal, and Negligible describe the effect. Frequent through Unlikely describe how often it is expected. Together they produce Low, Moderate, High, or Extremely High.</p>
  <p class="ac-muted">TOGAF leaves the line between Unacceptable, Tolerable, and Acceptable to the organization. This app treats Extremely High and High as Unacceptable, Moderate as Tolerable, and Low as Acceptable.</p>
  <div class="ac-class-list">
    {#each CLASSIFICATIONS as item (item.id)}
      <span class="ac-badge ac-badge-{item.color}">{item.label}</span><span class="ac-muted">{item.meaning}</span>
    {/each}
  </div>
</details>

<details class="ac-process-section">
  <summary>The ADM and where risk fits</summary>
  <div class="ac-process-adm-intro">
    <p class="ac-muted">
      The Architecture Development Method (ADM) is TOGAF's repeatable cycle for developing an architecture. A Preliminary phase prepares
      the organization; phases A to H then take the work from a vision to a running, governed architecture; and Requirements Management
      sits at the centre, feeding every phase.
    </p>
    <p class="ac-muted">
      The cycle is iterative. Phases are revisited as understanding grows, and a change in Phase H can start a new cycle. Risk work runs
      through all of it, not just one phase.
    </p>
  </div>
  <AdmCycle />
  <ul class="ac-process-adm">
    {#each ADM_GUIDE as guide, i (guide.id)}
      <li>
        <strong>{ADM_PHASES[i].label}</strong>
        <div class="ac-muted">{guide.purpose}</div>
        <div class="ac-hint ac-process-adm-outputs">Key outputs: {guide.outputs}</div>
        <div class="ac-process-adm-risk">Risk work: {ADM_RISK_WORK[guide.id]}</div>
      </li>
    {/each}
  </ul>
</details>

<details class="ac-process-section">
  <summary>Tips</summary>
  <ul class="ac-process-tips">
    {#each RISK_TIPS as tip (tip)}<li>{tip}</li>{/each}
  </ul>
</details>

<p class="ac-hint">TOGAF is a registered trademark of The Open Group. This page follows its risk technique. It is not the standard, and the wording here is this app's summary.</p>
