<script lang="ts">
  import { CLASSIFICATIONS, PROCESS_STEPS } from "../../domain/risks";
</script>

<p class="ac-muted">Six steps from the TOGAF risk technique. Rate effect and frequency before mitigation, then again after it. The combination is the impact.</p>
<ol class="ac-process">
  {#each PROCESS_STEPS as step (step.title)}
    <li><strong>{step.title}</strong><div class="ac-muted">{step.body}</div></li>
  {/each}
</ol>
<section class="ac-section">
  <h3>How a rating becomes a class</h3>
  <p class="ac-muted">Catastrophic, Critical, Marginal, and Negligible describe the effect. Frequent through Unlikely describe how often it is expected. Together they produce Low, Moderate, High, or Extremely High.</p>
  <p class="ac-muted">TOGAF leaves the line between Unacceptable, Tolerable, and Acceptable to the organization. This app treats Extremely High and High as Unacceptable, Moderate as Tolerable, and Low as Acceptable.</p>
  <div class="ac-class-list">
    {#each CLASSIFICATIONS as item (item.id)}
      <span class="ac-badge ac-badge-{item.color}">{item.label}</span><span class="ac-muted">{item.meaning}</span>
    {/each}
  </div>
</section>
<p class="ac-hint">TOGAF is a registered trademark of The Open Group. This page follows its risk technique. It is not the standard, and the wording here is this app's summary.</p>
