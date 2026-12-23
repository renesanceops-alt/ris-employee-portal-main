export function Hero() {
  return (
    <div className="flex flex-col gap-8 items-center">
      <h1 className="sr-only">RIS Payroll App</h1>
      <p className="text-3xl lg:text-4xl font-bold !leading-tight mx-auto max-w-xl text-center">
        Welcome to the RIS Payroll App!
      </p>
      <div className="w-full p-[1px] bg-gradient-to-r from-transparent via-foreground/10 to-transparent my-8" />
    </div>
  );
}
