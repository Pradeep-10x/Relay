'use client';

import React, { Suspense, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { useRouter, useSearchParams } from 'next/navigation';

import {
	ChevronLeftIcon,
	AlertCircle,
	CheckCircle2,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export default function AuthPage() {
	return (
		<Suspense fallback={<main className="min-h-screen bg-zinc-50" />}>
			<AuthForm />
		</Suspense>
	);
}

function AuthForm() {
	const router = useRouter();
	const isLogin = useSearchParams().get('mode') !== 'signup';
	
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [name, setName] = useState('');
	const [username, setUsername] = useState('');
	
	const [isLoading, setIsLoading] = useState(false);
	const [toast, setToast] = useState<{message: string, type: 'error' | 'success'} | null>(null);

	const showToast = (message: string, type: 'error' | 'success') => {
		setToast({ message, type });
		setTimeout(() => setToast(null), 4000);
	};

	const isUsernameValid = username.length >= 3 && username.length <= 20 && /^[a-zA-Z0-9_]+$/.test(username);
	const isPasswordValid = password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password);
	const isEmailValid = /\S+@\S+\.\S+/.test(email);
	const isNameValid = name.trim().length > 0;
	
	const isFormValid = isLogin 
		? (isEmailValid && isPasswordValid) 
		: (isNameValid && isUsernameValid && isEmailValid && isPasswordValid);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setToast(null);
		
		if (!isFormValid) {
			const missing = [];
			if (!isLogin && !isNameValid) missing.push("Name");
			if (!isLogin && !isUsernameValid) missing.push("Username");
			if (!isEmailValid) missing.push("Email pattern");
			if (!isPasswordValid) missing.push("Password requirements");
			showToast(`Action needed: Please resolve ${missing.join(", ")}`, 'error');
			return;
		}

		setIsLoading(true);

		const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
		const endpoint = isLogin ? '/api/v1/auth/login' : '/api/v1/auth/register';
		
		const payload = isLogin 
			? { email, password } 
			: { email, password, name, username };

		try {
			const res = await fetch(`${baseUrl}${endpoint}`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify(payload),
			});

			const data = await res.json();

			if (!res.ok) {
				throw new Error(data.message || 'Authentication failed');
			}

			if (data.accessToken) {
				localStorage.setItem('accessToken', data.accessToken);
			}
			
			showToast(isLogin ? "Welcome back!" : "Account created successfully!", 'success');
			setTimeout(() => {
				router.push('/onboarding');
			}, 1500);
		} catch (error) {
			showToast(error instanceof Error ? error.message : 'Authentication failed', 'error');
		} finally {
			setIsLoading(false);
		}
	};

	const handleGoogleLogin = () => {
		const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
		window.location.href = `${baseUrl}/api/v1/auth/google`;
	};

	const containerVariants: Variants = {
		hidden: { opacity: 0, scale: 0.95, rotate: 0 },
		show: {
			opacity: 1,
			scale: 1,
			rotate: 0,
			transition: { staggerChildren: 0.1, type: "spring", stiffness: 260, damping: 20 }
		}
	};
	
	const itemVariants: Variants = {
		hidden: { opacity: 0, y: 15, rotate: 0 },
		show: { opacity: 1, y: 0, rotate: 0, transition: { type: "spring", stiffness: 300, damping: 24 } }
	};

	return (
		<main className="relay-entry relative min-h-screen">
            <div className="relative flex min-h-screen flex-col justify-center px-4 pb-10 pt-20">
                <Button variant="ghost" className="absolute top-7 left-5" asChild>
					<Link href="/">
						<ChevronLeftIcon className='size-4 me-2' />
						Home
					</Link>
				</Button>
				<motion.div 
					key={isLogin ? 'login' : 'register'}
					initial="hidden"
					animate="show"
					variants={containerVariants}
					className="mx-auto w-full max-w-md space-y-6 bg-white p-8 sm:p-10 relay-sheet border border-zinc-200 relative z-10"
				>
					<motion.div variants={itemVariants} className="flex flex-col space-y-2">
						<Image src="/logo.svg" alt="Relay" width={40} height={40} className="mb-2 h-10 w-10 object-contain" loading="eager" unoptimized />
						<h1 className="text-3xl font-extrabold tracking-tight lg:text-4xl text-foreground">
							{isLogin ? "Welcome back" : "Create your account"}
						</h1>
						<p className="text-muted-foreground text-sm font-medium">
							{isLogin ? "Sign in to continue to your dashboard." : "Use your email or continue with Google."}
						</p>
					</motion.div>

					<motion.div variants={itemVariants}>
						<Button 
							type="button" 
							onClick={handleGoogleLogin}
							className="w-full h-11 bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800 transition-all font-medium shadow-sm rounded-lg"
						>
							<GoogleIcon className='size-5 me-2' />
							Continue with Google
						</Button>
					</motion.div>

					<motion.div variants={itemVariants}>
						<AuthSeparator />
					</motion.div>

					<motion.form 
						variants={itemVariants} 
						className="space-y-4" 
						onSubmit={handleSubmit}
					>

						{!isLogin && (
							<div className="space-y-4">
								<div className="relative group">
									<Input
										aria-label="Name" autoComplete="name" placeholder="Name"
										className="h-11 px-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 outline-none focus:outline-none ring-0 focus:ring-0 focus:border-zinc-300 dark:focus:border-zinc-700 transition-colors shadow-sm"
										type="text"
										value={name}
										onChange={(e) => setName(e.target.value)}
										required={!isLogin}
									/>
								</div>
								<div className="relative group">
									<Input
										aria-label="Username" autoComplete="username" placeholder="Username"
										className="h-11 px-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 outline-none focus:outline-none ring-0 focus:ring-0 focus:border-zinc-300 dark:focus:border-zinc-700 transition-colors shadow-sm"
										type="text"
										value={username}
										onChange={(e) => setUsername(e.target.value)}
										required={!isLogin}
									/>
									<div className={cn("absolute left-0 top-full mt-2 w-max max-w-xs rounded-md bg-zinc-900 dark:bg-zinc-100 p-2 text-xs text-zinc-50 dark:text-zinc-900 shadow-lg z-50 transition-opacity", !isUsernameValid ? "hidden group-focus-within:block opacity-0 group-focus-within:opacity-100" : "hidden")}>
										Must be 3-20 characters long.<br/>
										Letters, numbers, and underscores only.
										<div className="absolute -top-1 left-4 h-2 w-2 rotate-45 bg-zinc-900 dark:bg-zinc-100"></div>
									</div>
								</div>
							</div>
						)}

						<div className="relative group mt-2">
							<Input
								aria-label="Email address" autoComplete="email" placeholder="Email address"
								className="h-11 px-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 outline-none focus:outline-none ring-0 focus:ring-0 focus:border-zinc-300 dark:focus:border-zinc-700 transition-colors shadow-sm"
								type="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								required
							/>
						</div>

						<div className="relative group mt-2">
							<Input
								aria-label="Password" autoComplete={isLogin ? "current-password" : "new-password"} placeholder="Password"
								className="h-11 px-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 outline-none focus:outline-none ring-0 focus:ring-0 focus:border-zinc-300 dark:focus:border-zinc-700 transition-colors shadow-sm"
								type="password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								required
							/>
							<div className={cn("absolute left-0 top-full mt-2 w-max max-w-xs rounded-md bg-zinc-900 dark:bg-zinc-100 p-2 text-xs text-zinc-50 dark:text-zinc-900 shadow-lg z-50 transition-opacity", !isPasswordValid ? "hidden group-focus-within:block opacity-0 group-focus-within:opacity-100" : "hidden")}>
								Must remain strictly secure:<br/>
								• At least 8 characters<br/>
								• One uppercase & one lowercase letter<br/>
								• One number & one special character
								<div className="absolute -top-1 left-4 h-2 w-2 rotate-45 bg-zinc-900 dark:bg-zinc-100"></div>
							</div>
						</div>

						<Button 
							type="submit" 
							className={cn(
								"w-full h-11 mt-6 rounded-lg font-semibold tracking-wide transition-all shadow-sm",
								(!isFormValid || isLoading) ? "opacity-50 cursor-not-allowed bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:bg-zinc-900 dark:hover:bg-zinc-100" : "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
							)}
							disabled={isLoading}
						>
							<span>{isLoading ? "Please wait..." : (isLogin ? "Sign In" : "Create Account")}</span>
						</Button>
					</motion.form>

					<motion.div variants={itemVariants} className="mt-6 text-center text-sm font-medium text-zinc-600 dark:text-zinc-400">
						<Link
							href={isLogin ? '/auth?mode=signup' : '/auth'}
							replace
							scroll={false}
							onClick={() => setToast(null)}
							className="text-foreground hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors underline underline-offset-4 decoration-zinc-300 hover:decoration-zinc-900 dark:decoration-zinc-700 dark:hover:decoration-zinc-100"
						>
							{isLogin ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
						</Link>
					</motion.div>

					<motion.p variants={itemVariants} className="text-zinc-500 dark:text-zinc-500 mx-auto max-w-xs text-center text-xs mt-8">
						By clicking continue, you agree to our
							Terms of Service
							and
							Privacy Policy
						.
					</motion.p>
				</motion.div>
			</div>

			<AnimatePresence>
				{toast && (
					<motion.div
						initial={{ opacity: 0, x: 50, scale: 0.95 }}
						animate={{ opacity: 1, x: 0, scale: 1 }}
						exit={{ opacity: 0, x: 50, scale: 0.95 }}
						transition={{ type: "spring", stiffness: 400, damping: 30 }}
						className={cn(
							"fixed bottom-8 right-8 px-6 py-4 rounded-md shadow-xl z-50 flex items-center gap-3 border tracking-wide font-semibold text-sm",
							toast.type === 'error' 
								? "bg-red-50 text-red-600 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-900/50" 
								: "bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-400 dark:border-emerald-900/50"
						)}
					>
						{toast.type === 'error' ? <AlertCircle className="size-5" /> : <CheckCircle2 className="size-5" />}
						{toast.message}
					</motion.div>
				)}
			</AnimatePresence>
		</main>
	);
}

const GoogleIcon = (props: React.ComponentProps<'svg'>) => (
	<svg
		xmlns="http://www.w3.org/2000/svg"
		viewBox="0 0 24 24"
		fill="currentColor"
		{...props}
	>
		<g>
			<path d="M12.479,14.265v-3.279h11.049c0.108,0.571,0.164,1.247,0.164,1.979c0,2.46-0.672,5.502-2.84,7.669   C18.744,22.829,16.051,24,12.483,24C5.869,24,0.308,18.613,0.308,12S5.869,0,12.483,0c3.659,0,6.265,1.436,8.223,3.307L18.392,5.62   c-1.404-1.317-3.307-2.341-5.913-2.341C7.65,3.279,3.873,7.171,3.873,12s3.777,8.721,8.606,8.721c3.132,0,4.916-1.258,6.059-2.401   c0.927-0.927,1.537-2.251,1.777-4.059L12.479,14.265z" />
		</g>
	</svg>
);

const AuthSeparator = () => {
	return (
		<div className="flex w-full items-center justify-center">
			<div className="bg-border h-px w-full" />
			<span className="text-muted-foreground px-2 text-xs">OR</span>
			<div className="bg-border h-px w-full" />
		</div>
	);
};
