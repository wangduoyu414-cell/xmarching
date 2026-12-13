/** 中文赛事题名优先在季节词前换行，窄屏仍允许长句自然折行。 */
export function EventName({ name }: { name: string }) {
  return name.split(/(?<=[\p{Script=Han}])(?=[春夏秋冬]季)/u).map((phrase, index) => (
    <span key={index} className="inline-block max-w-full">
      {phrase}
    </span>
  ));
}
