<script lang="ts">
	import Phone from '@lucide/svelte/icons/phone';
</script>

<!-- Plain text only: no links, and 1669 is not a button or a tel: link (#14). -->
<footer>
	<div class="sources">
		<p>จัดทำโดย กองโรคจากการประกอบอาชีพและสิ่งแวดล้อม กรมควบคุมโรค</p>
		<p>เกณฑ์และคำแนะนำ: กรมอนามัย</p>
		<p>ข้อมูลพยากรณ์อากาศ: กรมอุตุนิยมวิทยา และ WeatherAPI.com</p>
		<p>ขอบเขตจังหวัด: กรมแผนที่ทหาร/OCHA (CC BY-IGO)</p>
		<p class="disclaimer">
			ข้อมูลนี้เป็นค่าคาดการณ์เพื่อเป็นข้อมูลทั่วไป อาจคลาดเคลื่อนจากสภาพจริง
			ไม่ควรใช้เป็นเกณฑ์เดียวในการตัดสินใจเรื่องความปลอดภัย โปรดติดตามประกาศของกรมอุตุนิยมวิทยา
		</p>
	</div>
	<div class="emergency">
		<Phone size={28} aria-hidden="true" />
		<div>
			<p>ถ้าพบผู้มีอาการ</p>
			<p>สับสน ชัก หมดสติ หรือ กรณีฉุกเฉิน</p>
			<p class="call">โทร 1669</p>
		</div>
	</div>
</footer>

<style>
	footer {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 2rem;
		align-items: center;
		justify-content: space-between;
		padding: 1rem;
		border-top: 1px solid var(--color-line);
		color: var(--color-muted);
		font-size: 0.875rem;
	}
	.sources {
		flex: 1 1 32rem;
		min-width: 0;
	}
	p {
		margin: 0.125rem 0;
	}
	.disclaimer {
		margin-top: 0.5rem;
	}
	.emergency {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		color: var(--color-error);
		font-size: 1.125rem;
		font-weight: 600;
		line-height: 1.75rem;
	}
	.emergency p {
		margin: 0;
	}
	.emergency .call {
		font-size: 2rem;
		line-height: 2.5rem;
	}
	/* Three lines on every phone from 360 px; a narrower one has no room for the second. */
	@container page (min-width: 360px) {
		.emergency {
			white-space: nowrap;
		}
	}
</style>
