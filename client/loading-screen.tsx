import React, { useId } from "react";

// Clip the existing artwork instead of replacing or redrawing the brand.
const crown =
  "M214 420 C187 411 203 376 230 350 C200 350 166 345 171 319 C173 296 207 270 235 256 C200 241 158 232 158 202 C157 170 220 153 278 163 C255 141 224 125 226 96 C227 48 312 53 393 104 C419 70 448 28 483 16 C512 4 519 37 506 62 L512 70 C554 39 592 20 620 17 C650 5 661 27 649 51 L560 176 C644 119 686 131 704 147 C726 173 697 191 658 210 L641 220 C664 220 680 231 687 248 L670 258 C642 270 617 280 602 291 C641 296 657 309 665 338 L630 339 C615 339 607 349 593 357 C622 371 635 396 641 418 C574 384 522 367 481 396 L445 433 C416 387 392 367 357 376 C313 376 250 404 214 420Z";
// Curved seams follow the crown's visible leaf veins, rather than cutting it
// into straight triangular slices. Adjacent pieces share the same seam.
const leaves = [
  {
    path: "M445 433 C410 370 310 327 230 350 C203 376 187 411 214 420 C250 404 313 376 357 376 C392 367 416 387 445 433Z",
    x: -170,
    y: -45,
    turn: -19,
  },
  {
    path: "M445 433 C478 371 541 333 593 357 C622 371 635 396 641 418 C574 384 522 367 481 396 L445 433Z",
    x: 170,
    y: -45,
    turn: 19,
  },
  {
    path: "M445 433 C422 333 332 268 235 256 C207 270 173 296 171 319 C166 345 200 350 230 350 C310 327 410 370 445 433Z",
    x: -190,
    y: -100,
    turn: -22,
  },
  {
    path: "M445 433 C463 333 537 284 602 291 C641 296 657 309 665 338 L630 339 C615 339 607 349 593 357 C541 333 478 371 445 433Z",
    x: 190,
    y: -100,
    turn: 22,
  },
  {
    path: "M445 433 C433 281 365 207 278 163 C220 153 157 170 158 202 C158 232 200 241 235 256 C332 268 422 333 445 433Z",
    x: -200,
    y: -170,
    turn: -25,
  },
  {
    path: "M445 433 C451 300 545 227 641 220 C664 220 680 231 687 248 L670 258 C642 270 617 280 602 291 C537 284 463 333 445 433Z",
    x: 200,
    y: -170,
    turn: 25,
  },
  {
    path: "M445 433 C448 281 449 193 393 104 C312 53 227 48 226 96 C224 125 255 141 278 163 C365 207 433 281 445 433Z",
    x: -120,
    y: -230,
    turn: -15,
  },
  {
    path: "M445 433 C450 252 493 193 560 176 C644 119 686 131 704 147 C726 173 697 191 658 210 L641 220 C545 227 451 300 445 433Z",
    x: 150,
    y: -230,
    turn: 18,
  },
  {
    path: "M445 433 C448 281 449 193 393 104 C419 70 448 28 483 16 C512 4 519 37 506 62 L512 70 L471 143 C456 223 446 321 445 433Z",
    x: -35,
    y: -280,
    turn: -7,
  },
  {
    path: "M445 433 C446 321 456 223 471 143 L512 70 C554 39 592 20 620 17 C650 5 661 27 649 51 L560 176 C493 193 450 252 445 433Z",
    x: 95,
    y: -270,
    turn: 12,
  },
].reverse();
export function LoadingLogo({
  leafStyle,
}: { leafStyle?: React.CSSProperties } = {}) {
  const id = "loading-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div className="brand" role="img" aria-label="Delipiña">
      <svg className="loading-logo" viewBox="0 0 1774 887" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-crown`}>
            <path d={crown} />
          </clipPath>
          <mask
            id={`${id}-base`}
            x="0"
            y="0"
            width="1774"
            height="887"
            maskUnits="userSpaceOnUse"
            style={{ maskType: "luminance" }}
          >
            <rect width="1774" height="887" fill="white" />
            {/* Cover the antialiased yellow fringe outside the traced leaf edge. */}
            <rect x="150" y="0" width="570" height="220" fill="black" />
            <path
              d={crown}
              fill="black"
              stroke="black"
              strokeWidth="18"
              strokeLinejoin="round"
            />
          </mask>
          {leaves.map((leaf, index) => (
            <clipPath key={index} id={`${id}-leaf-${index}`}>
              <path d={leaf.path} />
            </clipPath>
          ))}
        </defs>
        <image
          href="/logo.png"
          width="1774"
          height="887"
          mask={`url(#${id}-base)`}
        />
        {leaves.map(({ x, y, turn }, index) => (
          <g
            key={index}
            className={`loading-leaf loading-leaf-${index}`}
            style={
              {
                "--leaf-x": `${x}px`,
                "--leaf-y": `${y}px`,
                "--leaf-turn": `${turn}deg`,
                ...leafStyle,
              } as React.CSSProperties
            }
          >
            <g clipPath={`url(#${id}-crown)`}>
              <g clipPath={`url(#${id}-leaf-${index})`}>
                <image href="/logo.png" width="1774" height="887" />
              </g>
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
export function LoadingScreen() {
  return (
    <div className="splash" role="status" aria-label="Cargando Delipiña">
      <LoadingLogo />
      <div className="dots" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <b key={i} />
        ))}
      </div>
    </div>
  );
}
